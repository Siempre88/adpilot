-- ╔══════════════════════════════════════════════════════════════╗
-- ║  AdPilot — Varias cuentas publicitarias por usuario         ║
-- ╚══════════════════════════════════════════════════════════════╝
--
-- meta_connections ya permitía varias filas por usuario (UNIQUE user_id,
-- ad_account_id), pero toda la app leía "la conexión más reciente" y todos
-- los datos por user_id, así que conectar una segunda cuenta pisaba la primera.
--
-- Modelo:
--   profiles.active_ad_account_id  = cuenta que el usuario está viendo.
--   public.active_ad_account_id()  = esa cuenta (o la conexión más reciente).
--   Políticas RESTRICTIVE de SELECT = cada lectura ve SOLO la cuenta activa.
--
-- ⚠️ El filtro por cuenta vive AQUÍ, en RLS, no en el código. Las ~40 queries
-- de la app filtran por user_id y la base las acota a la cuenta activa. Si
-- una query "no devuelve" datos de otra cuenta, es por estas políticas.
-- Como UPDATE/DELETE también pasan por las políticas de SELECT, el sync
-- (soft-delete de campañas, is_current = false) queda acotado a la cuenta activa.

-- ─── Columnas ───
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS active_ad_account_id TEXT;
ALTER TABLE sync_log ADD COLUMN IF NOT EXISTS ad_account_id TEXT;

COMMENT ON COLUMN profiles.active_ad_account_id IS 'Cuenta publicitaria (act_...) que el usuario está viendo. NULL = la conexión más reciente.';
COMMENT ON COLUMN sync_log.ad_account_id IS 'Cuenta sincronizada. El rate limit y el "último sync" son por cuenta.';

-- ─── Cuenta activa del usuario autenticado ───
CREATE OR REPLACE FUNCTION public.active_ad_account_id()
RETURNS TEXT
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $$
  SELECT COALESCE(
    (SELECT p.active_ad_account_id
       FROM public.profiles p
      WHERE p.id = (SELECT auth.uid())),
    (SELECT m.ad_account_id
       FROM public.meta_connections m
      WHERE m.user_id = (SELECT auth.uid())
      ORDER BY m.connected_at DESC
      LIMIT 1)
  )
$$;

REVOKE EXECUTE ON FUNCTION public.active_ad_account_id() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.active_ad_account_id() TO authenticated;

-- ─── Backfill ───
UPDATE profiles p
   SET active_ad_account_id = (
         SELECT m.ad_account_id FROM meta_connections m
          WHERE m.user_id = p.id ORDER BY m.connected_at DESC LIMIT 1)
 WHERE p.active_ad_account_id IS NULL;

UPDATE sync_log s
   SET ad_account_id = (
         SELECT m.ad_account_id FROM meta_connections m
          WHERE m.user_id = s.user_id ORDER BY m.connected_at DESC LIMIT 1)
 WHERE s.ad_account_id IS NULL;

-- Todo sync nuevo queda etiquetado con la cuenta activa aunque el código no la mande.
ALTER TABLE sync_log ALTER COLUMN ad_account_id SET DEFAULT public.active_ad_account_id();

CREATE INDEX IF NOT EXISTS idx_campaigns_user_account ON campaigns (user_id, ad_account_id);
CREATE INDEX IF NOT EXISTS idx_sync_log_user_account ON sync_log (user_id, ad_account_id, completed_at DESC);

-- ─── Políticas RESTRICTIVE: solo la cuenta activa ───
-- Se combinan con AND sobre las políticas *_all_own existentes (user_id = auth.uid()).

DROP POLICY IF EXISTS campaigns_active_account ON campaigns;
CREATE POLICY campaigns_active_account ON campaigns
  AS RESTRICTIVE FOR SELECT
  USING (ad_account_id = (SELECT public.active_ad_account_id()));

DROP POLICY IF EXISTS sync_log_active_account ON sync_log;
CREATE POLICY sync_log_active_account ON sync_log
  AS RESTRICTIVE FOR SELECT
  USING (ad_account_id = (SELECT public.active_ad_account_id()));

-- Las tablas hijas heredan el filtro a través de campaigns (la subconsulta
-- corre con el RLS de campaigns, que ya solo muestra la cuenta activa).

DROP POLICY IF EXISTS insights_active_account ON ad_insights_daily;
CREATE POLICY insights_active_account ON ad_insights_daily
  AS RESTRICTIVE FOR SELECT
  USING (campaign_id IN (SELECT c.id FROM campaigns c));

DROP POLICY IF EXISTS scores_active_account ON campaign_scores;
CREATE POLICY scores_active_account ON campaign_scores
  AS RESTRICTIVE FOR SELECT
  USING (campaign_id IN (SELECT c.id FROM campaigns c));

DROP POLICY IF EXISTS signals_active_account ON campaign_signals;
CREATE POLICY signals_active_account ON campaign_signals
  AS RESTRICTIVE FOR SELECT
  USING (campaign_id IN (SELECT c.id FROM campaigns c));

DROP POLICY IF EXISTS recs_active_account ON recommendations;
CREATE POLICY recs_active_account ON recommendations
  AS RESTRICTIVE FOR SELECT
  USING (campaign_id IN (SELECT c.id FROM campaigns c));

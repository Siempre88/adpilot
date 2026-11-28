-- ╔══════════════════════════════════════════════════════════════╗
-- ║  AdPilot — Resultados por objetivo y metas por cuenta       ║
-- ╚══════════════════════════════════════════════════════════════╝
--
-- 1) ad_insights_daily guarda el resultado de las campañas de Tráfico
--    (visitas a la página, clics al enlace) y QUÉ evento se contó como
--    conversión. Antes solo existía "conversions", así que una campaña de
--    Tráfico se juzgaba como si fuera de Ventas.
--
-- 2) account_goals: metas (costo máximo por conversión, ROAS mínimo) por
--    cuenta publicitaria. Antes vivían en profiles, una sola para todas las
--    cuentas. Si no hay fila, el motor NO asume un target: dice que falta.

-- ─── 1) Resultados por objetivo ───
ALTER TABLE ad_insights_daily
  ADD COLUMN IF NOT EXISTS landing_page_views INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS link_clicks        INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS conversion_event   TEXT;

COMMENT ON COLUMN ad_insights_daily.landing_page_views IS 'Visitas a la página de destino (action landing_page_view). Resultado de campañas de Tráfico.';
COMMENT ON COLUMN ad_insights_daily.link_clicks IS 'Clics al enlace (action link_click).';
COMMENT ON COLUMN ad_insights_daily.conversion_event IS 'Evento contado en conversions: purchase | lead | complete_registration | messaging | mixed. NULL = ninguno.';

-- ─── 2) Metas por cuenta ───
CREATE TABLE IF NOT EXISTS account_goals (
  user_id        UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  ad_account_id  TEXT NOT NULL,
  target_cpa     NUMERIC(10,2),
  target_roas    NUMERIC(6,2),
  monthly_budget NUMERIC(12,2),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, ad_account_id)
);

COMMENT ON TABLE account_goals IS 'Metas de rentabilidad por cuenta publicitaria. Sin fila = sin meta (el motor no asume valores genéricos).';

ALTER TABLE account_goals ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS account_goals_all_own ON account_goals;
CREATE POLICY account_goals_all_own ON account_goals
  FOR ALL
  USING ((SELECT auth.uid()) = user_id)
  WITH CHECK ((SELECT auth.uid()) = user_id);

-- Las metas que el usuario ya había definido pasan a su cuenta activa.
INSERT INTO account_goals (user_id, ad_account_id, target_cpa, target_roas, monthly_budget)
SELECT p.id, p.active_ad_account_id, p.target_cpa, p.target_roas, p.monthly_budget
  FROM profiles p
 WHERE p.active_ad_account_id IS NOT NULL
   AND (p.target_cpa IS NOT NULL OR p.target_roas IS NOT NULL)
ON CONFLICT (user_id, ad_account_id) DO NOTHING;

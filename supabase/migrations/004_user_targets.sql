-- ╔══════════════════════════════════════════════════════════════╗
-- ║  AdPilot — Objetivos personalizados del usuario             ║
-- ║  El motor de scoring usa estas metas en lugar de los        ║
-- ║  defaults genéricos (DEFAULT_CONFIG).                       ║
-- ╚══════════════════════════════════════════════════════════════╝

ALTER TABLE profiles
  ADD COLUMN IF NOT EXISTS target_cpa     NUMERIC(10,2),
  ADD COLUMN IF NOT EXISTS target_roas    NUMERIC(6,2),
  ADD COLUMN IF NOT EXISTS monthly_budget NUMERIC(12,2);

COMMENT ON COLUMN profiles.target_cpa     IS 'Costo por adquisición objetivo del usuario ($). NULL = usar default genérico.';
COMMENT ON COLUMN profiles.target_roas    IS 'ROAS mínimo aceptable del usuario (x). NULL = usar default genérico.';
COMMENT ON COLUMN profiles.monthly_budget IS 'Presupuesto mensual de referencia ($). Contexto, no afecta el scoring por ahora.';

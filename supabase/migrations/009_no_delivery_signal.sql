-- 009 — Señal "sin entrega" (no_delivery)
-- Una campaña activa que dejó de mostrar anuncios. El motor la detecta al
-- sincronizar; la restricción de campaign_signals debe aceptar el tipo nuevo
-- (si no, el upsert de la señal falla en silencio).

ALTER TABLE public.campaign_signals
  DROP CONSTRAINT IF EXISTS campaign_signals_signal_type_check;

ALTER TABLE public.campaign_signals
  ADD CONSTRAINT campaign_signals_signal_type_check CHECK (
    signal_type = ANY (ARRAY[
      'creative_fatigue',
      'zombie_campaign',
      'high_cpa',
      'low_ctr',
      'ready_to_scale',
      'landing_problem',
      'audience_saturation',
      'overspend',
      'underspend',
      'learning_limited',
      'no_delivery'
    ])
  );

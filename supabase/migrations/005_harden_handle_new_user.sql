-- ╔══════════════════════════════════════════════════════════════╗
-- ║  AdPilot — Endurece handle_new_user()                       ║
-- ║  Corrige 3 avisos del linter de Supabase (0011, 0028, 0029) ║
-- ╚══════════════════════════════════════════════════════════════╝
--
-- handle_new_user() es SECURITY DEFINER y solo debe correr desde el trigger
-- on_auth_user_created. Por defecto Postgres da EXECUTE a PUBLIC, así que
-- quedaba expuesta en /rest/v1/rpc/handle_new_user para anon y authenticated.
--
-- La lógica de la función no cambia. El trigger sigue funcionando: Postgres
-- no exige EXECUTE al rol que dispara un trigger.

-- 0011: search_path fijo (el cuerpo ya usa nombres calificados: public.profiles)
ALTER FUNCTION public.handle_new_user() SET search_path = '';

-- 0028 / 0029: nadie la llama directamente por la API
REVOKE EXECUTE ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;

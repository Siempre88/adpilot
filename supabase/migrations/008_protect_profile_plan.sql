-- ╔══════════════════════════════════════════════════════════════╗
-- ║  AdPilot — El usuario no puede cambiarse el plan            ║
-- ╚══════════════════════════════════════════════════════════════╝
--
-- profiles_update_own deja que cada usuario edite SU fila, pero RLS filtra
-- filas, no columnas: cualquiera podía hacer desde el navegador
--     update profiles set plan = 'pro' where id = <su id>
-- y pasarse a Pro sin pagar. Lo mismo con email e id.
--
-- Fix: privilegios por columna. El rol authenticated solo puede escribir las
-- columnas que la app realmente edita. El plan solo lo cambia el servidor con
-- la service role (webhook de pagos) o un administrador.
--
-- ⚠️ Al agregar a profiles una columna que el usuario deba poder editar, hay
-- que incluirla en el GRANT UPDATE de abajo, o el update fallará con
-- "permission denied for table profiles".

REVOKE UPDATE ON public.profiles FROM authenticated, anon;
GRANT UPDATE (
  full_name,
  onboarding_done,
  active_ad_account_id,
  target_cpa,
  target_roas,
  monthly_budget,
  updated_at
) ON public.profiles TO authenticated;

-- El perfil lo crea el trigger handle_new_user. Si un cliente lo inserta a
-- mano, solo puede fijar su identidad: el plan toma el default ('free').
REVOKE INSERT ON public.profiles FROM authenticated, anon;
GRANT INSERT (id, email, full_name) ON public.profiles TO authenticated;

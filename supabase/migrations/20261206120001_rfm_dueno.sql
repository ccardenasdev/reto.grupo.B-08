-- 14 · El dueño también ve la cartera RFM, igual que el resto de funciones de gerencia.
-- Antes se comparaba app.rol_actual() con 'gerencia', y el dueño quedaba fuera.
-- app.exigir_rol traduce 'dueno' a 'gerencia' cuando la función es de gerencia.
-- La política RLS de la tabla no cambia: la lectura directa sigue siendo solo de gerencia.

create or replace function public.gerencia_rfm_cartera()
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform app.exigir_rol(array['gerencia']::public.rol_app[]);
  return (
    select coalesce(jsonb_agg(to_jsonb(r) order by (r.r_score + r.f_score + r.m_score) desc), '[]'::jsonb)
    from public.rfm_cartera r
  );
end
$$;
revoke all on function public.gerencia_rfm_cartera() from public, anon;
grant execute on function public.gerencia_rfm_cartera() to authenticated;

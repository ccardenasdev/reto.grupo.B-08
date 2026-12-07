-- Rol y esquema propios para la integración con la pasarela de pagos.
-- La contraseña NO va aquí (este archivo se sube a GitHub): se asigna aparte
-- en el SQL Editor de Supabase con:  alter role pasarela password '...';
--
-- Antes era 20261206120001_pasarela.sql, la misma versión que 20261206120001_rfm_dueno.sql:
-- dos migraciones con la misma versión hacen fallar `supabase db push`. En producción ya está
-- aplicada, así que se puede volver a ejecutar sin error y sin cambiar nada.
do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'pasarela') then
    create role pasarela login;
  end if;
end
$$;
create schema if not exists pasarela authorization pasarela;
alter role pasarela set search_path = pasarela;
revoke all on schema pasarela from public;

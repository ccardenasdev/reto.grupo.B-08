-- Rol y esquema propios para la integración con la pasarela de pagos.
-- La contraseña NO va aquí (este archivo se sube a GitHub): se asigna aparte
-- en el SQL Editor de Supabase con:  alter role pasarela password '...';
create role pasarela login;
create schema pasarela authorization pasarela;
alter role pasarela set search_path = pasarela;
revoke all on schema pasarela from public;

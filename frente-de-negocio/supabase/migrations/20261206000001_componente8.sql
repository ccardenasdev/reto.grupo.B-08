-- Componente 8 · Frente de Negocio (Marketing, Contenidos y E-Commerce)
-- Compatible con el esquema base de reto.grupo.B-08 (Postgres / Supabase)

-- 1. Campañas extendidas para atribución ?c=WA-CMP01 y lanzamiento, inversión, CPA y ROAS
alter table public.campanas
  add column if not exists codigo_enlace text,
  add column if not exists canal text,
  add column if not exists inversion_cop bigint not null default 0,
  add column if not exists valor_ventas_cop bigint not null default 0,
  add column if not exists es_lanzamiento boolean not null default false;

-- 2. Base de conocimiento en la base de datos (Contenidos Digitales)
create table if not exists public.base_conocimiento (
  id text primary key,
  categoria text not null,
  pregunta text not null,
  respuesta_oficial text not null,
  palabras_clave text not null,
  aplica_segmento text not null default 'ambos' check (aplica_segmento in ('taller', 'particular', 'ambos')),
  sku_relacionado text references public.productos (sku),
  activo boolean not null default true,
  creado_at timestamptz not null default now()
);
alter table public.base_conocimiento enable row level security;
revoke all on public.base_conocimiento from anon, authenticated;
grant select on public.base_conocimiento to authenticated;

-- 3. Instrucciones de Gemini versionadas (8 casos)
create table if not exists public.gemini_instrucciones (
  version text primary key,
  titulo text not null,
  activa boolean not null default false,
  system_prompt text not null,
  casos jsonb not null,
  creado_at timestamptz not null default now()
);
alter table public.gemini_instrucciones enable row level security;
revoke all on public.gemini_instrucciones from anon, authenticated;

-- 4. Ofertas con vigencia en API y control de margen mínimo
create table if not exists public.ofertas_negocio (
  oferta_id text primary key,
  nombre text not null,
  codigo text unique not null,
  porcentaje_descuento numeric(5, 2) not null check (porcentaje_descuento > 0 and porcentaje_descuento <= 50),
  segmento_objetivo text not null default 'ambos' check (segmento_objetivo in ('taller', 'particular', 'ambos')),
  fecha_inicio date not null,
  fecha_fin date not null,
  margen_minimo_pct numeric(5, 2) not null default 18.00,
  activa boolean not null default true
);
alter table public.ofertas_negocio enable row level security;

-- 5. Cartera RFM: EXCLUSIVA PARA GERENCIA ("la cartera RFM solo la ve gerencia")
create table if not exists public.rfm_cartera (
  cliente_codigo text primary key,
  tipo_cliente public.tipo_cliente not null,
  modalidad_pago text not null,
  cupo_credito_cop bigint not null default 0,
  recencia_dias integer not null,
  frecuencia_compras integer not null,
  monto_total_cop bigint not null,
  margen_aportado_cop bigint not null,
  r_score integer not null check (r_score between 1 and 5),
  f_score integer not null check (f_score between 1 and 5),
  m_score integer not null check (m_score between 1 and 5),
  segmento_rfm text not null,
  ultima_compra date not null
);
alter table public.rfm_cartera enable row level security;

create policy "rfm exclusivo gerencia" on public.rfm_cartera
  for select to authenticated
  using (app.rol_actual() = 'gerencia');

revoke all on public.rfm_cartera from anon, authenticated;
grant select on public.rfm_cartera to authenticated;

create or replace function public.gerencia_rfm_cartera()
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
begin
  if app.rol_actual() is distinct from 'gerencia' then
    raise exception 'no_autorizado' using errcode = '42501';
  end if;
  return (
    select coalesce(jsonb_agg(to_jsonb(r) order by (r.r_score + r.f_score + r.m_score) desc), '[]'::jsonb)
    from public.rfm_cartera r
  );
end
$$;
revoke all on function public.gerencia_rfm_cartera() from public, anon;
grant execute on function public.gerencia_rfm_cartera() to authenticated;

-- 6. Seguimiento Make (máximo 2 mensajes por solicitud; plazo 2 min prueba jurado / 120 min prod)
alter table public.solicitudes
  add column if not exists mensajes_enviados integer not null default 0 check (mensajes_enviados between 0 and 2),
  add column if not exists alerta_make_at timestamptz,
  add column if not exists oferta_aplicada text references public.ofertas_negocio (oferta_id);

-- Carsystem Repuestos · prototipo académico
-- 01 · Esquema base. RLS activado en todas las tablas y denegación por defecto.

create schema if not exists app;
revoke all on schema app from public;
grant usage on schema app to authenticated, service_role;

-- Supabase concede permisos amplios por defecto en "public". Aquí se retiran.
alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke all on sequences from anon, authenticated;
alter default privileges in schema public revoke all on functions from public, anon, authenticated;

create type public.rol_app as enum ('asesor', 'bodega', 'coordinadora', 'gerencia');
create type public.estado_solicitud as enum (
  'recibida', 'en_revision', 'precio_enviado', 'aprobada',
  'perdida', 'alistada', 'en_ruta', 'entregada'
);
create type public.tipo_cliente as enum ('taller', 'particular');
create type public.canal_solicitud as enum ('web', 'whatsapp', 'telefono', 'mostrador', 'instagram', 'correo');
create type public.tipo_movimiento as enum ('conteo_inicial', 'entrada', 'salida', 'ajuste');
create type public.estado_descuento as enum ('solicitado', 'aprobado', 'rechazado');
create type public.tipo_consentimiento as enum ('tratamiento_datos', 'marketing');

create table public.user_roles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  rol public.rol_app not null,
  nombre_visible text not null check (char_length(nombre_visible) between 2 and 80),
  activo boolean not null default true,
  creado_at timestamptz not null default now()
);

create table public.campanas (
  campana_id text primary key check (campana_id ~ '^[A-Za-z0-9_-]{1,40}$'),
  nombre text not null check (char_length(nombre) <= 120)
);

create table public.productos (
  sku text primary key check (sku ~ '^[A-Z]{2}-[0-9]{3}$'),
  nombre text not null check (char_length(nombre) <= 120),
  categoria text not null check (char_length(categoria) <= 60),
  precio_cop integer not null check (precio_cop > 0),
  marca text not null check (char_length(marca) <= 60),
  referencia text not null unique check (char_length(referencia) <= 60),
  compatibilidad_texto text not null check (char_length(compatibilidad_texto) <= 300),
  especificacion text not null check (char_length(especificacion) <= 300),
  garantia_meses integer not null check (garantia_meses >= 0),
  stock_minimo integer not null check (stock_minimo >= 0),
  ubicacion text not null check (char_length(ubicacion) <= 60),
  activo boolean not null default true
);

-- Costo y proveedor viven aparte: ninguna vista pública los toca.
create table public.producto_privado (
  sku text primary key references public.productos (sku),
  proveedor text not null check (char_length(proveedor) <= 120),
  costo_promedio_cop integer not null check (costo_promedio_cop >= 0),
  tiempo_reposicion_dias integer not null check (tiempo_reposicion_dias >= 0)
);

-- Compatibilidad estructurada. Sin años o con variantes => requiere_asesor.
create table public.compatibilidades (
  id bigint generated always as identity primary key,
  sku text not null references public.productos (sku),
  marca_vehiculo text check (char_length(marca_vehiculo) <= 40),
  modelo text check (char_length(modelo) <= 40),
  anio_desde integer check (anio_desde between 1950 and 2100),
  anio_hasta integer check (anio_hasta between 1950 and 2100),
  motor text check (char_length(motor) <= 40),
  condicion text check (char_length(condicion) <= 120),
  requiere_asesor boolean not null,
  check (anio_desde is null or anio_hasta is null or anio_desde <= anio_hasta),
  -- Una fila sin años nunca puede presentarse como compatibilidad confirmada.
  check (requiere_asesor or (anio_desde is not null and anio_hasta is not null))
);
create index compatibilidades_sku_idx on public.compatibilidades (sku);

create table public.solicitudes (
  id uuid primary key default gen_random_uuid(),
  codigo text not null unique check (char_length(codigo) between 10 and 32),
  estado public.estado_solicitud not null default 'recibida',
  canal public.canal_solicitud not null default 'web',
  tipo_cliente public.tipo_cliente not null,
  vehiculo text not null check (char_length(vehiculo) between 2 and 120),
  campana_origen text check (campana_origen ~ '^[A-Za-z0-9_-]{1,40}$'),
  asesor_id uuid references auth.users (id) on delete set null,
  recibida_at timestamptz not null default now(),
  primera_respuesta_at timestamptz,
  precio_enviado_at timestamptz,
  motivo_perdida text check (char_length(motivo_perdida) between 3 and 200),
  subtotal_cop bigint not null default 0 check (subtotal_cop >= 0),
  descuento_cop bigint not null default 0 check (descuento_cop >= 0),
  total_cop bigint not null default 0 check (total_cop >= 0),
  es_demo boolean not null default false,
  check (estado <> 'perdida' or motivo_perdida is not null)
);
create index solicitudes_asesor_idx on public.solicitudes (asesor_id);
create index solicitudes_estado_idx on public.solicitudes (estado);

-- Separada porque RLS filtra filas, no columnas: bodega y gerencia no llegan aquí.
create table public.solicitud_contacto (
  solicitud_id uuid primary key references public.solicitudes (id) on delete restrict,
  nombre text not null check (char_length(nombre) between 2 and 100),
  telefono text not null check (telefono ~ '^\+?[0-9]{7,15}$')
);

create table public.solicitud_items (
  id uuid primary key default gen_random_uuid(),
  solicitud_id uuid not null references public.solicitudes (id) on delete restrict,
  sku text not null references public.productos (sku),
  cantidad integer not null check (cantidad between 1 and 99),
  precio_unitario_cop integer not null check (precio_unitario_cop > 0),
  disponible boolean,
  confirmado_por uuid,
  confirmado_at timestamptz,
  unique (solicitud_id, sku)
);

create table public.consentimientos (
  id bigint generated always as identity primary key,
  solicitud_id uuid not null references public.solicitudes (id) on delete restrict,
  tipo public.tipo_consentimiento not null,
  otorgado boolean not null,
  version_aviso text not null check (char_length(version_aviso) <= 20),
  otorgado_at timestamptz not null default now(),
  check (tipo <> 'tratamiento_datos' or otorgado),
  unique (solicitud_id, tipo)
);

create table public.descuentos (
  id uuid primary key default gen_random_uuid(),
  solicitud_id uuid not null references public.solicitudes (id) on delete restrict,
  porcentaje numeric(5, 2) not null check (porcentaje > 0 and porcentaje <= 100),
  motivo text not null check (char_length(motivo) between 3 and 200),
  estado public.estado_descuento not null default 'solicitado',
  solicitado_por uuid,
  solicitado_at timestamptz not null default now(),
  resuelto_por uuid,
  resuelto_at timestamptz
);
create unique index descuentos_un_pendiente on public.descuentos (solicitud_id) where estado = 'solicitado';
create unique index descuentos_un_aprobado on public.descuentos (solicitud_id) where estado = 'aprobado';

-- El saldo de un producto es la suma de esta tabla. Sin FK a auth.users: es append-only.
create table public.movimientos_stock (
  id bigint generated always as identity primary key,
  sku text not null references public.productos (sku),
  cantidad integer not null check (cantidad <> 0),
  tipo public.tipo_movimiento not null,
  motivo text not null check (char_length(motivo) between 3 and 200),
  usuario_id uuid,
  solicitud_id uuid references public.solicitudes (id) on delete restrict,
  creado_at timestamptz not null default now()
);
create index movimientos_sku_idx on public.movimientos_stock (sku);

create table public.audit_log (
  id bigint generated always as identity primary key,
  tabla text not null,
  registro_id text,
  accion text not null,
  actor uuid,
  actor_rol text,
  fecha timestamptz not null default now(),
  valor_anterior jsonb,
  valor_nuevo jsonb
);

create table public.limites_peticiones (
  clave text primary key check (char_length(clave) <= 120),
  ventana_inicio timestamptz not null default now(),
  conteo integer not null default 0
);

create table public.intentos_seguimiento (
  clave text primary key check (char_length(clave) <= 120),
  fallos integer not null default 0,
  primer_fallo timestamptz not null default now(),
  bloqueado_hasta timestamptz
);

-- RLS en todas las tablas. Sin política equivale a denegar.
alter table public.user_roles enable row level security;
alter table public.campanas enable row level security;
alter table public.productos enable row level security;
alter table public.producto_privado enable row level security;
alter table public.compatibilidades enable row level security;
alter table public.solicitudes enable row level security;
alter table public.solicitud_contacto enable row level security;
alter table public.solicitud_items enable row level security;
alter table public.consentimientos enable row level security;
alter table public.descuentos enable row level security;
alter table public.movimientos_stock enable row level security;
alter table public.audit_log enable row level security;
alter table public.limites_peticiones enable row level security;
alter table public.intentos_seguimiento enable row level security;

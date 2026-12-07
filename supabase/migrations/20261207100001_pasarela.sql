-- 17 · Pasarela de pagos Carsystem Pay dentro de la base.
-- Porta el módulo carsystem-payment-gateway (antes un servicio Node/Express aparte): idempotencia con clave
-- única, máquina de estados, historial inmutable, simulador de proveedor, auditoría, panel y vistas de analítica.
-- La tienda ya no llama a un servidor externo: la Edge Function `pagar` usa pasarela_pagar_pedido().
-- Reemplaza a 20261206100001_pasarela.sql (cliente HTTP de la pasarela externa), que nunca se aplicó.
-- El esquema `pasarela` y su rol (del servicio Node) no se tocan.
--
-- Diferencias con el servicio original, por correr dentro de Postgres:
-- * Cada intento es una sola transacción: reclamar la clave, cobrar en el simulador y cerrar se confirman
--   juntos. Dos peticiones con la misma clave se ordenan por el bloqueo de la fila, así que nunca hay dos
--   cobros. Se conservan el plazo de bloqueo y la respuesta 202 por si una clave quedara en proceso.
-- * El simulador no espera: registra una latencia simulada (250-900 ms; 1500 ms si el banco "no responde").
-- * Las tablas llevan el prefijo pasarela_ para no chocar con las de la tienda (public.clientes ya existe).
-- * No hay webhook de proveedor: con el simulador, la confirmación de un pago pendiente se hace desde el panel.

-- 1. Pedidos de la tienda: enlace con la pasarela -------------------------------------------------
alter table public.solicitudes
  add column pago_idempotency_key uuid,
  add column pago_id_transaccion uuid,
  add column pago_codigo_respuesta text check (char_length(pago_codigo_respuesta) <= 40),
  add column pago_actualizado_at timestamptz,
  -- Medio y decisión del simulador del primer intento: los reintentos repiten la misma petición, como haría
  -- un banco real (cambiar de opinión en el navegador no cambia un cobro ya enviado).
  add column pago_metodo text check (pago_metodo in ('PSE', 'TARJETA_CREDITO', 'TARJETA_DEBITO')),
  add column pago_simulacion text check (pago_simulacion in ('APROBADO', 'RECHAZADO', 'PENDIENTE', 'ERROR_TEMPORAL', 'TIMEOUT'));
create unique index solicitudes_pago_idem_idx on public.solicitudes (pago_idempotency_key) where pago_idempotency_key is not null;

-- 2. Modelo de la pasarela --------------------------------------------------------------------------
-- clientes 1─N pagos 1─N transacciones 1─N historial; idempotencia 1─1 transacciones, 1─N intentos.
-- No guarda números de tarjeta, CVV ni credenciales financieras.
create table public.pasarela_clientes (
  id_cliente uuid primary key default gen_random_uuid(),
  nombre varchar(120) not null check (char_length(btrim(nombre)) >= 2),
  correo varchar(160) not null unique check (correo = lower(correo)),
  telefono varchar(20),
  fecha_registro timestamptz not null default now()
);

create table public.pasarela_pagos (
  id_pago uuid primary key default gen_random_uuid(),
  -- Una referencia de orden solo puede cobrarse una vez (segunda barrera contra duplicados).
  referencia_pago varchar(64) not null unique,
  id_cliente uuid not null references public.pasarela_clientes (id_cliente),
  concepto varchar(120) not null,
  descripcion varchar(500),
  valor numeric(14, 2) not null check (valor > 0),
  moneda char(3) not null default 'COP' check (moneda = 'COP'),
  metodo_pago varchar(20) not null check (metodo_pago in ('TARJETA_CREDITO', 'TARJETA_DEBITO', 'PSE')),
  estado_pago varchar(12) not null default 'EN_PROCESO'
    check (estado_pago in ('EN_PROCESO', 'APROBADO', 'RECHAZADO', 'PENDIENTE', 'CANCELADO', 'ERROR')),
  fecha_creacion timestamptz not null default now(),
  fecha_actualizacion timestamptz not null default now()
);
create index pasarela_pagos_estado_fecha_idx on public.pasarela_pagos (estado_pago, fecha_creacion desc);
create index pasarela_pagos_fecha_idx on public.pasarela_pagos (fecha_creacion desc);
create index pasarela_pagos_cliente_idx on public.pasarela_pagos (id_cliente);
create index pasarela_pagos_metodo_idx on public.pasarela_pagos (metodo_pago);

create table public.pasarela_transacciones (
  id_transaccion uuid primary key default gen_random_uuid(),
  id_pago uuid not null references public.pasarela_pagos (id_pago),
  proveedor varchar(30) not null,
  identificador_proveedor varchar(80),
  estado_transaccion varchar(12) not null default 'EN_PROCESO'
    check (estado_transaccion in ('EN_PROCESO', 'APROBADO', 'RECHAZADO', 'PENDIENTE', 'CANCELADO', 'ERROR')),
  valor_transaccion numeric(14, 2) not null check (valor_transaccion > 0),
  codigo_respuesta varchar(40),
  mensaje_respuesta varchar(255),
  fecha_creacion timestamptz not null default now(),
  fecha_procesamiento timestamptz,
  duracion_ms integer check (duracion_ms is null or duracion_ms >= 0),
  respuesta_proveedor jsonb
);
create index pasarela_tx_pago_idx on public.pasarela_transacciones (id_pago);
create index pasarela_tx_estado_idx on public.pasarela_transacciones (estado_transaccion);
create unique index pasarela_tx_proveedor_idx on public.pasarela_transacciones (proveedor, identificador_proveedor)
  where identificador_proveedor is not null;

create table public.pasarela_idempotencia (
  id uuid primary key default gen_random_uuid(),
  idempotency_key varchar(255) not null unique, -- barrera principal contra cobros duplicados
  request_hash char(64) not null,                -- SHA-256 del contenido normalizado
  id_transaccion uuid references public.pasarela_transacciones (id_transaccion),
  estado varchar(16) not null default 'EN_PROCESO'
    check (estado in ('EN_PROCESO', 'COMPLETADA', 'FALLO_TEMPORAL', 'FALLIDA')),
  codigo_http integer,
  respuesta_original jsonb,
  intentos integer not null default 1 check (intentos >= 1),
  bloqueado_hasta timestamptz,
  fecha_creacion timestamptz not null default now(),
  fecha_actualizacion timestamptz not null default now(),
  fecha_finalizacion timestamptz,
  fecha_expiracion timestamptz not null
);
create index pasarela_idem_estado_idx on public.pasarela_idempotencia (estado, bloqueado_hasta);
create index pasarela_idem_tx_idx on public.pasarela_idempotencia (id_transaccion);

create table public.pasarela_idempotencia_intentos (
  id bigint generated always as identity primary key,
  id_idempotencia uuid not null references public.pasarela_idempotencia (id),
  numero_intento integer not null,
  resultado varchar(20) not null default 'EN_CURSO'
    check (resultado in ('EN_CURSO', 'APROBADO', 'RECHAZADO', 'PENDIENTE', 'ERROR_TEMPORAL', 'ABANDONADO')),
  codigo_http integer,
  detalle_error varchar(255),
  fecha_inicio timestamptz not null default now(),
  fecha_fin timestamptz,
  unique (id_idempotencia, numero_intento)
);

-- Historial de estados: solo inserción.
create table public.pasarela_historial (
  id_evento bigint generated always as identity primary key,
  id_transaccion uuid not null references public.pasarela_transacciones (id_transaccion),
  estado_anterior varchar(12),
  estado_nuevo varchar(12) not null,
  descripcion varchar(255) not null,
  usuario_responsable varchar(80) not null,
  fecha_evento timestamptz not null default now()
);
create index pasarela_historial_tx_idx on public.pasarela_historial (id_transaccion, fecha_evento);
create trigger historial_sin_cambios before update or delete on public.pasarela_historial
  for each row execute function app.bloquear_mutacion();
create trigger historial_sin_truncate before truncate on public.pasarela_historial
  for each statement execute function app.bloquear_mutacion();

-- Accesos y acciones (pagos creados, consultados, cancelados, confirmados y exportaciones). Solo inserción.
create table public.pasarela_auditoria (
  id_auditoria bigint generated always as identity primary key,
  actor varchar(80) not null,
  rol varchar(20),
  accion varchar(60) not null,
  recurso varchar(120),
  detalle jsonb,
  fecha timestamptz not null default now()
);
create index pasarela_auditoria_fecha_idx on public.pasarela_auditoria (fecha desc);
create trigger auditoria_sin_cambios before update or delete on public.pasarela_auditoria
  for each row execute function app.bloquear_mutacion();
create trigger auditoria_sin_truncate before truncate on public.pasarela_auditoria
  for each statement execute function app.bloquear_mutacion();

-- Sin políticas: el navegador nunca lee estas tablas; solo las funciones del servidor.
alter table public.pasarela_clientes enable row level security;
alter table public.pasarela_pagos enable row level security;
alter table public.pasarela_transacciones enable row level security;
alter table public.pasarela_idempotencia enable row level security;
alter table public.pasarela_idempotencia_intentos enable row level security;
alter table public.pasarela_historial enable row level security;
alter table public.pasarela_auditoria enable row level security;
revoke all on public.pasarela_clientes, public.pasarela_pagos, public.pasarela_transacciones,
  public.pasarela_idempotencia, public.pasarela_idempotencia_intentos, public.pasarela_historial,
  public.pasarela_auditoria
from anon, authenticated;
-- El servidor lee el modelo (soporte y conciliación); el historial y la auditoría no se reescriben.
grant select, insert, update on public.pasarela_clientes, public.pasarela_pagos, public.pasarela_transacciones,
  public.pasarela_idempotencia, public.pasarela_idempotencia_intentos
to service_role;
grant select, insert on public.pasarela_historial, public.pasarela_auditoria to service_role;
revoke delete, truncate on public.pasarela_clientes, public.pasarela_pagos, public.pasarela_transacciones,
  public.pasarela_idempotencia, public.pasarela_idempotencia_intentos from service_role;
revoke update, delete, truncate on public.pasarela_historial, public.pasarela_auditoria from service_role;

-- 3. Utilidades -------------------------------------------------------------------------------------
create function app.pasarela_iso(p timestamptz)
returns text language sql stable set search_path = ''
as $$ select to_char(p at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') $$;

create function app.pasarela_pct(p_n numeric, p_d numeric)
returns numeric language sql immutable set search_path = ''
as $$ select case when coalesce(p_d, 0) > 0 then round(p_n * 100.0 / p_d, 2) else 0 end $$;

-- Cuerpo de error con el formato de la API original: { ok: false, error: { code, message, retryable, details } }.
create function app.pasarela_cuerpo_error(p_codigo text, p_mensaje text, p_reintentable boolean default false, p_detalles jsonb default null)
returns jsonb language sql immutable set search_path = ''
as $$
  select jsonb_build_object('ok', false, 'error',
    jsonb_strip_nulls(jsonb_build_object('code', p_codigo, 'message', p_mensaje, 'retryable', p_reintentable, 'details', p_detalles)))
$$;

create function app.pasarela_resultado_error(p_status integer, p_codigo text, p_mensaje text, p_detalles jsonb default null)
returns jsonb language sql immutable set search_path = ''
as $$
  select jsonb_build_object('status', p_status, 'replayed', false,
    'body', app.pasarela_cuerpo_error(p_codigo, p_mensaje, false, p_detalles))
$$;

-- Máquina de estados: solo el servidor cambia estados.
create function app.pasarela_puede(p_de text, p_a text)
returns boolean language sql immutable set search_path = ''
as $$
  select case p_de
    when 'EN_PROCESO' then p_a in ('APROBADO', 'RECHAZADO', 'PENDIENTE', 'ERROR')
    when 'ERROR' then p_a = 'EN_PROCESO'                         -- reintento con la misma transacción
    when 'PENDIENTE' then p_a in ('APROBADO', 'RECHAZADO', 'CANCELADO')
    else false                                                    -- APROBADO, RECHAZADO y CANCELADO son finales
  end
$$;

-- Valida y normaliza el cuerpo del pago. Devuelve { entrada } o { errores: [{ campo, mensaje }] }.
create function app.pasarela_validar(p jsonb)
returns jsonb
language plpgsql immutable set search_path = ''
as $$
declare
  c_sensible constant text := '^(card.*|numero_?tarjeta|tarjeta_?numero|pan|cvv2?|cvc2?|clave|password|pin|expir.*|fecha_?vencimiento|cuenta.*)$';
  c_metodos constant text[] := array['TARJETA_CREDITO', 'TARJETA_DEBITO', 'PSE'];
  c_simulaciones constant text[] := array['APROBADO', 'RECHAZADO', 'PENDIENTE', 'ERROR_TEMPORAL', 'TIMEOUT', 'DUPLICADA'];
  c_texto constant text := 'string';
  v_err jsonb := '[]'::jsonb;
  v_k text;
  v_cli jsonb;
  v_ref text;
  v_concepto text;
  v_desc text;
  v_valor numeric;
  v_moneda text := 'COP';
  v_metodo text;
  v_sim text := 'APROBADO';
  v_nombre text;
  v_correo text;
  v_tel text;
begin
  if p is null or jsonb_typeof(p) <> 'object' then
    return jsonb_build_object('errores', jsonb_build_array(jsonb_build_object('campo', 'body', 'mensaje', 'Se esperaba un objeto JSON')));
  end if;

  for v_k in select jsonb_object_keys(p) loop
    if v_k ~* c_sensible then
      v_err := v_err || jsonb_build_object('campo', v_k, 'mensaje', 'Campo financiero sensible no permitido: esta pasarela no recibe datos de tarjeta ni cuentas');
    elsif v_k <> all (array['referencia_pago', 'concepto', 'descripcion', 'valor', 'moneda', 'metodo_pago', 'cliente', 'simulacion']) then
      v_err := v_err || jsonb_build_object('campo', v_k, 'mensaje', 'Campo no permitido');
    end if;
  end loop;

  if jsonb_typeof(p -> 'referencia_pago') = c_texto then v_ref := btrim(p ->> 'referencia_pago'); end if;
  if v_ref is null or v_ref !~ '^[A-Za-z0-9_-]{3,64}$' then
    v_err := v_err || jsonb_build_object('campo', 'referencia_pago', 'mensaje', '3-64 caracteres: letras, números, guion y guion bajo');
  end if;

  if jsonb_typeof(p -> 'concepto') = c_texto then v_concepto := btrim(p ->> 'concepto'); end if;
  if v_concepto is null or char_length(v_concepto) not between 3 and 120 then
    v_err := v_err || jsonb_build_object('campo', 'concepto', 'mensaje', 'Entre 3 y 120 caracteres');
  end if;

  if coalesce(jsonb_typeof(p -> 'descripcion'), 'null') <> 'null' then
    if jsonb_typeof(p -> 'descripcion') <> c_texto or char_length(btrim(p ->> 'descripcion')) > 500 then
      v_err := v_err || jsonb_build_object('campo', 'descripcion', 'mensaje', 'Máximo 500 caracteres');
    else
      v_desc := nullif(btrim(p ->> 'descripcion'), '');
    end if;
  end if;

  if jsonb_typeof(p -> 'valor') = 'number' then v_valor := (p ->> 'valor')::numeric; end if;
  if v_valor is null or v_valor <= 0 or v_valor > 100000000 or v_valor * 100 <> trunc(v_valor * 100) then
    v_err := v_err || jsonb_build_object('campo', 'valor', 'mensaje', 'Número mayor a 0 y hasta 100000000, máximo 2 decimales');
  end if;

  if p ? 'moneda' then
    v_moneda := case when jsonb_typeof(p -> 'moneda') = c_texto then btrim(p ->> 'moneda') end;
    if v_moneda is distinct from 'COP' then
      v_err := v_err || jsonb_build_object('campo', 'moneda', 'mensaje', 'Solo se admite COP');
    end if;
  end if;

  if jsonb_typeof(p -> 'metodo_pago') = c_texto then v_metodo := btrim(p ->> 'metodo_pago'); end if;
  if v_metodo is null or not (v_metodo = any (c_metodos)) then
    v_err := v_err || jsonb_build_object('campo', 'metodo_pago', 'mensaje', 'Debe ser uno de: ' || array_to_string(c_metodos, ', '));
  end if;

  if p ? 'simulacion' then
    v_sim := case when jsonb_typeof(p -> 'simulacion') = c_texto then btrim(p ->> 'simulacion') end;
    if v_sim is null or not (v_sim = any (c_simulaciones)) then
      v_err := v_err || jsonb_build_object('campo', 'simulacion', 'mensaje', 'Debe ser uno de: ' || array_to_string(c_simulaciones, ', '));
    end if;
  end if;

  v_cli := p -> 'cliente';
  if v_cli is null or jsonb_typeof(v_cli) <> 'object' then
    v_err := v_err || jsonb_build_object('campo', 'cliente', 'mensaje', 'Objeto requerido');
  else
    for v_k in select jsonb_object_keys(v_cli) loop
      if v_k ~* c_sensible then
        v_err := v_err || jsonb_build_object('campo', 'cliente.' || v_k, 'mensaje', 'Campo financiero sensible no permitido: esta pasarela no recibe datos de tarjeta ni cuentas');
      elsif v_k <> all (array['nombre', 'correo', 'telefono']) then
        v_err := v_err || jsonb_build_object('campo', 'cliente.' || v_k, 'mensaje', 'Campo no permitido');
      end if;
    end loop;
    if jsonb_typeof(v_cli -> 'nombre') = c_texto then v_nombre := btrim(v_cli ->> 'nombre'); end if;
    if v_nombre is null or char_length(v_nombre) not between 2 and 120 then
      v_err := v_err || jsonb_build_object('campo', 'cliente.nombre', 'mensaje', 'Entre 2 y 120 caracteres');
    end if;
    if jsonb_typeof(v_cli -> 'correo') = c_texto then v_correo := lower(btrim(v_cli ->> 'correo')); end if;
    if v_correo is null or v_correo !~ '^[^\s@]{1,64}@[^\s@]{1,100}\.[^\s@]{2,}$' or char_length(v_correo) > 160 then
      v_err := v_err || jsonb_build_object('campo', 'cliente.correo', 'mensaje', 'Correo no válido');
    end if;
    if coalesce(jsonb_typeof(v_cli -> 'telefono'), 'null') <> 'null' and coalesce(v_cli ->> 'telefono', '') <> '' then
      if jsonb_typeof(v_cli -> 'telefono') = c_texto then v_tel := btrim(v_cli ->> 'telefono'); end if;
      if v_tel is null or v_tel !~ '^\+?[0-9]{7,15}$' then
        v_err := v_err || jsonb_build_object('campo', 'cliente.telefono', 'mensaje', '7-15 dígitos, opcional prefijo +');
      end if;
    end if;
  end if;

  if jsonb_array_length(v_err) > 0 then
    return jsonb_build_object('errores', v_err);
  end if;
  return jsonb_build_object('entrada', jsonb_build_object(
    'referencia_pago', v_ref, 'concepto', v_concepto, 'descripcion', v_desc, 'valor', round(v_valor, 2),
    'moneda', v_moneda, 'metodo_pago', v_metodo, 'simulacion', v_sim,
    'cliente', jsonb_build_object('nombre', v_nombre, 'correo', v_correo, 'telefono', v_tel)
  ));
end
$$;

-- Vista pública de un pago (pago + transacción + cliente), con el formato de la API original.
create function app.pasarela_dto(p_id_transaccion uuid)
returns jsonb language sql stable set search_path = ''
as $$
  select jsonb_build_object(
    'id_transaccion', t.id_transaccion, 'id_pago', p.id_pago, 'referencia_pago', p.referencia_pago,
    'estado', p.estado_pago, 'valor', p.valor, 'moneda', p.moneda, 'metodo_pago', p.metodo_pago,
    'concepto', p.concepto, 'descripcion', p.descripcion,
    'fecha', app.pasarela_iso(p.fecha_creacion), 'fecha_actualizacion', app.pasarela_iso(p.fecha_actualizacion),
    'fecha_procesamiento', app.pasarela_iso(t.fecha_procesamiento), 'duracion_ms', t.duracion_ms,
    'codigo_respuesta', t.codigo_respuesta, 'mensaje', t.mensaje_respuesta,
    'proveedor', t.proveedor, 'identificador_proveedor', t.identificador_proveedor,
    'cliente', jsonb_build_object('nombre', c.nombre, 'correo', c.correo, 'telefono', c.telefono)
  )
  from public.pasarela_transacciones t
  join public.pasarela_pagos p on p.id_pago = t.id_pago
  join public.pasarela_clientes c on c.id_cliente = p.id_cliente
  where t.id_transaccion = p_id_transaccion
$$;

create function app.pasarela_anotar(p_tx uuid, p_anterior text, p_nuevo text, p_descripcion text, p_usuario text)
returns void language sql set search_path = ''
as $$
  insert into public.pasarela_historial (id_transaccion, estado_anterior, estado_nuevo, descripcion, usuario_responsable)
  values (p_tx, p_anterior, p_nuevo, left(p_descripcion, 255), left(coalesce(p_usuario, 'sistema'), 80))
$$;

create function app.pasarela_auditar(p_accion text, p_recurso text, p_detalle jsonb, p_actor text default null)
returns void language sql set search_path = ''
as $$
  insert into public.pasarela_auditoria (actor, rol, accion, recurso, detalle)
  values (
    left(coalesce(p_actor, (select auth.uid())::text, 'sistema'), 80),
    (select ur.rol::text from public.user_roles ur where ur.user_id = (select auth.uid()) limit 1),
    p_accion, left(p_recurso, 120), p_detalle
  )
$$;

-- Cambia el estado del pago y de su transacción a la vez.
create function app.pasarela_fijar_estado(
  p_tx uuid, p_estado text, p_codigo text default null, p_mensaje text default null, p_identificador text default null,
  p_duracion integer default null, p_respuesta jsonb default null, p_procesada boolean default false
)
returns void language plpgsql set search_path = ''
as $$
declare
  v_pago uuid;
begin
  update public.pasarela_transacciones
     set estado_transaccion = p_estado,
         identificador_proveedor = coalesce(p_identificador, identificador_proveedor),
         codigo_respuesta = coalesce(left(p_codigo, 40), codigo_respuesta),
         mensaje_respuesta = coalesce(left(p_mensaje, 255), mensaje_respuesta),
         duracion_ms = coalesce(p_duracion, duracion_ms),
         respuesta_proveedor = coalesce(p_respuesta, respuesta_proveedor),
         fecha_procesamiento = case when p_procesada then now() else fecha_procesamiento end
   where id_transaccion = p_tx
  returning id_pago into v_pago;
  update public.pasarela_pagos set estado_pago = p_estado, fecha_actualizacion = now() where id_pago = v_pago;
end
$$;

-- 4. Simulador del proveedor ------------------------------------------------------------------------
-- No se conecta a ningún banco ni mueve dinero. Escenarios: APROBADO, RECHAZADO, PENDIENTE,
-- DUPLICADA (aprobado), ERROR_TEMPORAL (falla el intento 1 y aprueba el 2) y TIMEOUT (fallan el 1 y el 2,
-- aprueba el 3). Es determinista: el identificador del proveedor se deriva de la transacción.
create function app.pasarela_simular(p_tx uuid, p_simulacion text, p_intento integer)
returns jsonb
language plpgsql immutable set search_path = ''
as $$
declare
  v_id text := 'SIM-' || upper(left(encode(sha256(convert_to(p_tx::text, 'UTF8')), 'hex'), 16));
  v_latencia integer := 250 + (('x' || substr(md5(p_tx::text || ':' || p_intento), 1, 4))::bit(16)::integer % 651);
  v_tras text := case when p_simulacion in ('ERROR_TEMPORAL', 'TIMEOUT') then ' tras reintento' else '' end;
begin
  if p_simulacion = 'ERROR_TEMPORAL' and p_intento < 2 then
    return jsonb_build_object('temporal', true, 'codigo', 'ERROR_TEMPORAL', 'duracion_ms', v_latencia,
      'mensaje', 'Servicio del proveedor no disponible temporalmente');
  elsif p_simulacion = 'TIMEOUT' and p_intento < 3 then
    return jsonb_build_object('temporal', true, 'codigo', 'TIMEOUT', 'duracion_ms', 1500,
      'mensaje', 'Tiempo de espera agotado con el proveedor');
  end if;
  return jsonb_build_object('temporal', false, 'identificador_proveedor', v_id, 'duracion_ms', v_latencia,
      'respuesta', jsonb_build_object('simulated', true, 'scenario', p_simulacion, 'attempt', p_intento))
    || case p_simulacion
         when 'RECHAZADO' then jsonb_build_object('estado', 'RECHAZADO', 'codigo', 'SIM_51', 'mensaje', 'Pago rechazado (simulado): fondos insuficientes')
         when 'PENDIENTE' then jsonb_build_object('estado', 'PENDIENTE', 'codigo', 'SIM_PEND', 'mensaje', 'Pago pendiente de confirmación (simulado)')
         else jsonb_build_object('estado', 'APROBADO', 'codigo', 'SIM_00', 'mensaje', 'Pago aprobado (simulado)' || v_tras)
       end;
end
$$;

-- 5. Motor de pagos con idempotencia ----------------------------------------------------------------
-- Un intento contra el proveedor. La fila de idempotencia ya está reclamada (EN_PROCESO) por esta transacción.
create function app.pasarela_intentar(p_idem uuid, p_simulacion text, p_actor text)
returns jsonb
language plpgsql set search_path = ''
as $$
declare
  c_max_intentos constant integer := 5;
  v_i public.pasarela_idempotencia;
  v_estado text;
  v_sim jsonb;
  v_agotado boolean;
  v_http integer;
  v_cuerpo jsonb;
begin
  select * into v_i from public.pasarela_idempotencia where id = p_idem for update;
  insert into public.pasarela_idempotencia_intentos (id_idempotencia, numero_intento) values (v_i.id, v_i.intentos);

  select estado_transaccion into v_estado from public.pasarela_transacciones where id_transaccion = v_i.id_transaccion for update;
  if v_estado = 'ERROR' then
    perform app.pasarela_fijar_estado(v_i.id_transaccion, 'EN_PROCESO');
    perform app.pasarela_anotar(v_i.id_transaccion, 'ERROR', 'EN_PROCESO', 'Reintento #' || v_i.intentos, p_actor);
    v_estado := 'EN_PROCESO';
  end if;

  v_sim := app.pasarela_simular(v_i.id_transaccion, p_simulacion, v_i.intentos);

  -- Falla transitoria: el pago queda en ERROR y la clave en FALLO_TEMPORAL para reintentar con la misma clave.
  if (v_sim ->> 'temporal')::boolean then
    v_agotado := v_i.intentos >= c_max_intentos;
    v_http := case when v_sim ->> 'codigo' = 'TIMEOUT' then 504 else 503 end;
    v_cuerpo := case
      when v_agotado then app.pasarela_cuerpo_error('REINTENTOS_AGOTADOS', 'Se agotaron los reintentos permitidos para esta operación', false)
      else app.pasarela_cuerpo_error(case v_http when 504 then 'PROVEEDOR_TIMEOUT' else 'PROVEEDOR_ERROR_TEMPORAL' end,
        (v_sim ->> 'mensaje') || '. Reintente con la misma Idempotency-Key.', true)
    end;
    if app.pasarela_puede(v_estado, 'ERROR') then
      perform app.pasarela_fijar_estado(v_i.id_transaccion, 'ERROR', v_sim ->> 'codigo', v_sim ->> 'mensaje', null, (v_sim ->> 'duracion_ms')::integer);
      perform app.pasarela_anotar(v_i.id_transaccion, v_estado, 'ERROR', 'Intento #' || v_i.intentos || ': ' || (v_sim ->> 'mensaje'), 'proveedor:simulator');
    end if;
    update public.pasarela_idempotencia_intentos
       set resultado = 'ERROR_TEMPORAL', codigo_http = v_http, detalle_error = left(v_sim ->> 'mensaje', 255), fecha_fin = now()
     where id_idempotencia = v_i.id and numero_intento = v_i.intentos;
    if v_agotado then
      update public.pasarela_idempotencia
         set estado = 'FALLIDA', codigo_http = 502, respuesta_original = v_cuerpo, bloqueado_hasta = null,
             fecha_actualizacion = now(), fecha_finalizacion = now()
       where id = v_i.id;
      return jsonb_build_object('status', 502, 'body', v_cuerpo, 'replayed', false);
    end if;
    update public.pasarela_idempotencia
       set estado = 'FALLO_TEMPORAL', bloqueado_hasta = null, fecha_actualizacion = now()
     where id = v_i.id;
    return jsonb_build_object('status', v_http, 'body', v_cuerpo, 'replayed', false, 'retry_after', 2);
  end if;

  if not app.pasarela_puede(v_estado, v_sim ->> 'estado') then
    raise exception 'transicion_invalida' using errcode = '22023';
  end if;
  perform app.pasarela_fijar_estado(
    v_i.id_transaccion, v_sim ->> 'estado', v_sim ->> 'codigo', v_sim ->> 'mensaje', v_sim ->> 'identificador_proveedor',
    (v_sim ->> 'duracion_ms')::integer, v_sim -> 'respuesta', true
  );
  perform app.pasarela_anotar(v_i.id_transaccion, v_estado, v_sim ->> 'estado',
    (v_sim ->> 'codigo') || ': ' || (v_sim ->> 'mensaje'), 'proveedor:simulator');
  v_cuerpo := jsonb_build_object('ok', true, 'data', app.pasarela_dto(v_i.id_transaccion));
  update public.pasarela_idempotencia
     set estado = 'COMPLETADA', codigo_http = 201, respuesta_original = v_cuerpo, bloqueado_hasta = null,
         fecha_actualizacion = now(), fecha_finalizacion = now()
   where id = v_i.id;
  update public.pasarela_idempotencia_intentos
     set resultado = v_sim ->> 'estado', codigo_http = 201, fecha_fin = now()
   where id_idempotencia = v_i.id and numero_intento = v_i.intentos;
  return jsonb_build_object('status', 201, 'body', v_cuerpo, 'replayed', false);
end
$$;

-- Crea y procesa un pago. Devuelve { status, body, replayed, retry_after? } con los códigos de la API original:
-- 201 procesado o repetido · 202 en proceso · 400 clave inválida · 409 conflicto o referencia duplicada ·
-- 410 clave vencida · 422 validación · 502 reintentos agotados · 503/504 falla temporal (reintentar con la misma clave).
create function app.pasarela_procesar(p_clave text, p_entrada jsonb, p_actor text)
returns jsonb
language plpgsql set search_path = ''
as $$
declare
  c_max_intentos constant integer := 5;
  v_val jsonb;
  v_e jsonb;
  v_hash text;
  v_i public.pasarela_idempotencia;
  v_cliente uuid;
  v_pago uuid;
  v_tx uuid;
  v_restriccion text;
  v_cuerpo jsonb;
begin
  if coalesce(p_clave, '') = '' then
    return app.pasarela_resultado_error(400, 'IDEMPOTENCY_KEY_REQUERIDA', 'El encabezado Idempotency-Key es obligatorio');
  end if;
  if p_clave !~ '^[A-Za-z0-9_.:-]{8,128}$' then
    return app.pasarela_resultado_error(400, 'IDEMPOTENCY_KEY_INVALIDA', 'Idempotency-Key debe tener 8-128 caracteres [A-Za-z0-9_-.:] (se recomienda un UUID v4)');
  end if;
  v_val := app.pasarela_validar(p_entrada);
  if v_val ? 'errores' then
    return app.pasarela_resultado_error(422, 'VALIDACION', 'Los datos enviados no son válidos', v_val -> 'errores');
  end if;
  v_e := v_val -> 'entrada';
  -- jsonb guarda las claves en un orden fijo: el mismo contenido da siempre el mismo texto y el mismo hash.
  v_hash := encode(sha256(convert_to(v_e::text, 'UTF8')), 'hex');

  -- Reclamar la clave y crear cliente, pago, transacción e historial. Si la referencia ya existe se revierte
  -- todo, incluida la clave. Una petición simultánea con la misma clave espera aquí a que esta termine.
  begin
    insert into public.pasarela_idempotencia (idempotency_key, request_hash, bloqueado_hasta, fecha_expiracion)
    values (p_clave, v_hash, now() + interval '30 seconds', now() + interval '24 hours')
    on conflict (idempotency_key) do nothing
    returning * into v_i;

    if v_i.id is not null then
      insert into public.pasarela_clientes (nombre, correo, telefono)
      values (v_e #>> '{cliente,nombre}', v_e #>> '{cliente,correo}', v_e #>> '{cliente,telefono}')
      on conflict (correo) do update
        set nombre = excluded.nombre, telefono = coalesce(excluded.telefono, public.pasarela_clientes.telefono)
      returning id_cliente into v_cliente;
      insert into public.pasarela_pagos (referencia_pago, id_cliente, concepto, descripcion, valor, moneda, metodo_pago)
      values (v_e ->> 'referencia_pago', v_cliente, v_e ->> 'concepto', v_e ->> 'descripcion', (v_e ->> 'valor')::numeric,
              v_e ->> 'moneda', v_e ->> 'metodo_pago')
      returning id_pago into v_pago;
      insert into public.pasarela_transacciones (id_pago, proveedor, valor_transaccion)
      values (v_pago, 'simulator', (v_e ->> 'valor')::numeric)
      returning id_transaccion into v_tx;
      update public.pasarela_idempotencia set id_transaccion = v_tx where id = v_i.id;
      perform app.pasarela_anotar(v_tx, null, 'EN_PROCESO', 'Solicitud de pago recibida', p_actor);
      perform app.pasarela_auditar('pago_creado', v_tx::text, jsonb_build_object('referencia_pago', v_e ->> 'referencia_pago'), p_actor);
    end if;
  exception when unique_violation then
    get stacked diagnostics v_restriccion = constraint_name;
    if v_restriccion = 'pasarela_pagos_referencia_pago_key' then
      return app.pasarela_resultado_error(409, 'REFERENCIA_DUPLICADA',
        'Ya existe un pago con esa referencia_pago. Use otra referencia para una nueva orden.');
    end if;
    raise;
  end;

  if v_i.id is not null then
    return app.pasarela_intentar(v_i.id, v_e ->> 'simulacion', p_actor);
  end if;

  -- La clave ya existía: decidir según su estado.
  select * into v_i from public.pasarela_idempotencia where idempotency_key = p_clave for update;
  if v_i.request_hash <> v_hash then
    return app.pasarela_resultado_error(409, 'IDEMPOTENCY_KEY_CONFLICT', 'La Idempotency-Key ya fue usada con un contenido diferente');
  end if;
  if v_i.estado in ('COMPLETADA', 'FALLIDA') then
    return jsonb_build_object('status', v_i.codigo_http, 'body', v_i.respuesta_original, 'replayed', true);
  end if;
  if v_i.estado = 'EN_PROCESO' and v_i.bloqueado_hasta > now() then
    return jsonb_build_object('status', 202, 'replayed', false, 'retry_after', 2, 'body', jsonb_build_object('ok', true,
      'data', app.pasarela_dto(v_i.id_transaccion)
        || jsonb_build_object('estado', 'EN_PROCESO', 'mensaje', 'La operación con esta Idempotency-Key sigue en proceso')));
  end if;
  -- FALLO_TEMPORAL (o EN_PROCESO con el bloqueo vencido): reintento controlado sobre la misma transacción.
  if v_i.fecha_expiracion <= now() then
    return app.pasarela_resultado_error(410, 'IDEMPOTENCY_KEY_EXPIRADA',
      'La Idempotency-Key expiró sin completarse; cree una nueva orden con otra clave y otra referencia');
  end if;
  if v_i.intentos >= c_max_intentos then
    v_cuerpo := app.pasarela_cuerpo_error('REINTENTOS_AGOTADOS', 'Se agotaron los reintentos permitidos para esta operación', false);
    update public.pasarela_idempotencia
       set estado = 'FALLIDA', codigo_http = 502, respuesta_original = v_cuerpo, bloqueado_hasta = null,
           fecha_actualizacion = now(), fecha_finalizacion = now()
     where id = v_i.id;
    return jsonb_build_object('status', 502, 'body', v_cuerpo, 'replayed', true);
  end if;
  update public.pasarela_idempotencia
     set intentos = intentos + 1, estado = 'EN_PROCESO', bloqueado_hasta = now() + interval '30 seconds', fecha_actualizacion = now()
   where id = v_i.id;
  return app.pasarela_intentar(v_i.id, v_e ->> 'simulacion', p_actor);
end
$$;

-- Confirmación asíncrona del proveedor (simulada desde el panel): PENDIENTE → APROBADO/RECHAZADO, o cancelación.
-- Idempotente. Si el pago es de un pedido de la tienda, el pedido se actualiza en la misma transacción.
create function app.pasarela_aplicar_evento(p_tx uuid, p_estado text, p_codigo text, p_mensaje text, p_actor text)
returns jsonb
language plpgsql set search_path = ''
as $$
declare
  v_p public.pasarela_pagos;
begin
  select p.* into v_p
    from public.pasarela_pagos p join public.pasarela_transacciones t on t.id_pago = p.id_pago
   where t.id_transaccion = p_tx
   for update of p;
  if not found then
    raise exception 'no_encontrado' using errcode = 'P0002';
  end if;
  if v_p.estado_pago = p_estado then
    return jsonb_build_object('aplicado', false, 'motivo', 'ya_aplicado', 'estado', v_p.estado_pago);
  end if;
  if not app.pasarela_puede(v_p.estado_pago, p_estado) then
    return jsonb_build_object('aplicado', false, 'motivo', 'transicion_ignorada', 'estado', v_p.estado_pago);
  end if;
  perform app.pasarela_fijar_estado(p_tx, p_estado, p_codigo, p_mensaje, null, null, null, true);
  perform app.pasarela_anotar(p_tx, v_p.estado_pago, p_estado, p_codigo || ': ' || p_mensaje, p_actor);

  update public.solicitudes
     set estado_pago = case p_estado when 'APROBADO' then 'aprobado_simulado' else 'rechazado_simulado' end,
         pago_codigo_respuesta = left(p_codigo, 40),
         pago_actualizado_at = now()
   where pago_id_transaccion = p_tx
     and metodo_pago = 'pago_simulado'
     and estado_pago = 'pendiente';
  return jsonb_build_object('aplicado', true, 'estado', p_estado, 'id_transaccion', p_tx);
end
$$;

-- 6. Funciones para el servidor (service_role) -----------------------------------------------------
-- Para integraciones de servidor (otros módulos): equivale a POST /api/payments con la cabecera Idempotency-Key.
create function public.pasarela_crear_pago(p_clave text, p_entrada jsonb)
returns jsonb language sql security definer set search_path = ''
as $$ select app.pasarela_procesar(p_clave, p_entrada, 'integracion') $$;

-- Cobro de un pedido de la tienda. El valor, el cliente y la clave de idempotencia salen de la base, nunca
-- del navegador; la clave se crea una sola vez por pedido y se reutiliza en cada reintento.
create function public.pasarela_pagar_pedido(p_codigo text, p_metodo text default 'PSE', p_simulacion text default 'APROBADO')
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_s record;
  v_r jsonb;
  v_tx uuid;
  v_d jsonb;
begin
  if p_metodo is null or p_metodo not in ('PSE', 'TARJETA_CREDITO', 'TARJETA_DEBITO')
     or p_simulacion is null or p_simulacion not in ('APROBADO', 'RECHAZADO', 'PENDIENTE', 'ERROR_TEMPORAL', 'TIMEOUT') then
    return app.pasarela_resultado_error(422, 'VALIDACION', 'Medio de pago o simulación no válidos');
  end if;
  update public.solicitudes
     set pago_idempotency_key = coalesce(pago_idempotency_key, gen_random_uuid()),
         pago_metodo = coalesce(pago_metodo, p_metodo),
         pago_simulacion = coalesce(pago_simulacion, p_simulacion)
   where codigo = upper(left(coalesce(p_codigo, ''), 32))
     and metodo_pago = 'pago_simulado'
     and estado_pago = 'pendiente'
     and total_cop > 0
  returning id, codigo, total_cop, cliente_id, pago_idempotency_key, pago_metodo, pago_simulacion into v_s;
  if not found then
    return app.pasarela_resultado_error(404, 'PEDIDO_NO_DISPONIBLE', 'El pedido no existe, no se paga en línea o ya tiene el pago resuelto');
  end if;

  v_r := app.pasarela_procesar(v_s.pago_idempotency_key::text, jsonb_build_object(
    'referencia_pago', v_s.codigo,
    'concepto', 'Pedido ' || v_s.codigo || ' Carsystem Repuestos',
    'valor', v_s.total_cop,
    'moneda', 'COP',
    'metodo_pago', v_s.pago_metodo,
    'simulacion', v_s.pago_simulacion,
    -- Un pedido sin cuenta no tiene correo y la pasarela lo exige: se usa una dirección que no se entrega.
    'cliente', (
      select jsonb_build_object(
        'nombre', c.nombre,
        'telefono', c.telefono,
        'correo', case
          when char_length(u.email) <= 160 and lower(u.email) ~ '^[^\s@]{1,64}@[^\s@]{1,100}\.[^\s@]{2,}$' then lower(u.email)
          else 'pedido-' || lower(v_s.codigo) || '@carsystem.invalid'
        end)
      from public.solicitud_contacto c
      left join auth.users u on u.id = v_s.cliente_id
      where c.solicitud_id = v_s.id
    )
  ), 'tienda');

  select i.id_transaccion into v_tx from public.pasarela_idempotencia i
   where i.idempotency_key = v_s.pago_idempotency_key::text;
  -- Respuesta repetida: manda el estado actual del cobro (pudo confirmarse o cancelarse después).
  if v_tx is not null and (v_r ->> 'status')::integer = 201 and (v_r ->> 'replayed')::boolean then
    v_r := jsonb_set(v_r, '{body,data}', app.pasarela_dto(v_tx));
  end if;

  -- El pedido queda enlazado a la transacción aunque el banco haya fallado; solo un resultado final lo cierra.
  v_d := case when (v_r ->> 'status')::integer = 201 then v_r #> '{body,data}' end;
  if v_tx is not null then
    update public.solicitudes
       set estado_pago = case v_d ->> 'estado'
                           when 'APROBADO' then 'aprobado_simulado'
                           when 'RECHAZADO' then 'rechazado_simulado'
                           when 'CANCELADO' then 'rechazado_simulado'
                           else estado_pago
                         end,
           pago_id_transaccion = v_tx,
           pago_codigo_respuesta = coalesce(left(v_d ->> 'codigo_respuesta', 40), pago_codigo_respuesta),
           pago_actualizado_at = now()
     where id = v_s.id;
  end if;
  return v_r || jsonb_build_object('referencia', v_s.codigo, 'valor', v_s.total_cop);
end
$$;

-- 7. Panel (gerencia y el dueño, con MFA) -----------------------------------------------------------
-- Filtros: desde y hasta (AAAA-MM-DD, día de Bogotá), estado, metodo_pago y referencia (contiene).
create function app.pasarela_filtros(
  p jsonb, out desde timestamptz, out hasta timestamptz, out estado text, out metodo text, out referencia text
)
language plpgsql stable set search_path = ''
as $$
declare
  v text;
begin
  p := coalesce(p, '{}'::jsonb);
  v := nullif(btrim(p ->> 'desde'), '');
  if v is not null then
    if v !~ '^\d{4}-\d{2}-\d{2}$' then raise exception 'datos_invalidos' using errcode = '22023'; end if;
    desde := v::date::timestamp at time zone 'America/Bogota';
  end if;
  v := nullif(btrim(p ->> 'hasta'), '');
  if v is not null then
    if v !~ '^\d{4}-\d{2}-\d{2}$' then raise exception 'datos_invalidos' using errcode = '22023'; end if;
    hasta := (v::date + 1)::timestamp at time zone 'America/Bogota';
  end if;
  estado := nullif(p ->> 'estado', '');
  if estado is not null and estado <> all (array['EN_PROCESO', 'APROBADO', 'RECHAZADO', 'PENDIENTE', 'CANCELADO', 'ERROR']) then
    raise exception 'datos_invalidos' using errcode = '22023';
  end if;
  metodo := nullif(p ->> 'metodo_pago', '');
  if metodo is not null and metodo <> all (array['TARJETA_CREDITO', 'TARJETA_DEBITO', 'PSE']) then
    raise exception 'datos_invalidos' using errcode = '22023';
  end if;
  v := nullif(btrim(p ->> 'referencia'), '');
  if v is not null then
    if char_length(v) > 64 then raise exception 'datos_invalidos' using errcode = '22023'; end if;
    referencia := '%' || replace(replace(replace(v, '\', '\\'), '%', '\%'), '_', '\_') || '%';
  end if;
end
$$;

create function app.pasarela_pagos_filtrados(p jsonb)
returns setof public.pasarela_pagos
language plpgsql stable set search_path = ''
as $$
declare
  f record;
begin
  select * into f from app.pasarela_filtros(p);
  return query
    select x.* from public.pasarela_pagos x
     where (f.desde is null or x.fecha_creacion >= f.desde)
       and (f.hasta is null or x.fecha_creacion < f.hasta)
       and (f.estado is null or x.estado_pago = f.estado)
       and (f.metodo is null or x.metodo_pago = f.metodo)
       and (f.referencia is null or x.referencia_pago ilike f.referencia escape '\');
end
$$;

-- Indicadores: totales, valor procesado (solo aprobados), tasas, tiempo promedio, por medio de pago y serie.
create function public.pasarela_panel_resumen(p_filtros jsonb default '{}')
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_unidad text;
  v_t record;
begin
  perform app.exigir_rol(array['gerencia']::public.rol_app[]);
  v_unidad := case coalesce(p_filtros ->> 'granularidad', 'dia') when 'dia' then 'day' when 'semana' then 'week' when 'mes' then 'month' end;
  if v_unidad is null then
    raise exception 'datos_invalidos' using errcode = '22023';
  end if;

  select count(*)::integer as total,
         count(*) filter (where p.estado_pago = 'APROBADO')::integer as aprobados,
         count(*) filter (where p.estado_pago = 'RECHAZADO')::integer as rechazados,
         count(*) filter (where p.estado_pago = 'PENDIENTE')::integer as pendientes,
         count(*) filter (where p.estado_pago = 'EN_PROCESO')::integer as en_proceso,
         count(*) filter (where p.estado_pago = 'CANCELADO')::integer as cancelados,
         count(*) filter (where p.estado_pago = 'ERROR')::integer as con_error,
         coalesce(sum(p.valor), 0) as valor_solicitado,
         coalesce(sum(p.valor) filter (where p.estado_pago = 'APROBADO'), 0) as valor_aprobado,
         round(avg(t.duracion_ms))::integer as tiempo_ms
    into v_t
    from app.pasarela_pagos_filtrados(p_filtros) p
    left join public.pasarela_transacciones t on t.id_pago = p.id_pago;

  return jsonb_build_object(
    'total_transacciones', v_t.total,
    'aprobados', v_t.aprobados, 'rechazados', v_t.rechazados, 'pendientes', v_t.pendientes,
    'en_proceso', v_t.en_proceso, 'cancelados', v_t.cancelados, 'con_error', v_t.con_error,
    'valor_total_solicitado', v_t.valor_solicitado,
    'valor_total_procesado', v_t.valor_aprobado,
    'tasa_aprobacion_pct', app.pasarela_pct(v_t.aprobados, v_t.total),
    'tasa_rechazo_pct', app.pasarela_pct(v_t.rechazados, v_t.total),
    'tasa_aprobacion_resueltos_pct', app.pasarela_pct(v_t.aprobados, v_t.aprobados + v_t.rechazados),
    'tiempo_promedio_procesamiento_ms', v_t.tiempo_ms,
    'por_metodo_pago', coalesce((
      select jsonb_agg(jsonb_build_object('metodo_pago', m.metodo_pago, 'total', m.total, 'aprobados', m.aprobados,
               'valor_aprobado', m.valor_aprobado) order by m.total desc, m.metodo_pago)
        from (select p.metodo_pago, count(*)::integer as total,
                     count(*) filter (where p.estado_pago = 'APROBADO')::integer as aprobados,
                     coalesce(sum(p.valor) filter (where p.estado_pago = 'APROBADO'), 0) as valor_aprobado
                from app.pasarela_pagos_filtrados(p_filtros) p group by p.metodo_pago) m
    ), '[]'::jsonb),
    'serie', coalesce((
      select jsonb_agg(jsonb_build_object('periodo', s.periodo, 'total', s.total, 'aprobados', s.aprobados,
               'rechazados', s.rechazados, 'pendientes', s.pendientes, 'valor_aprobado', s.valor_aprobado) order by s.periodo)
        from (select to_char(date_trunc(v_unidad, p.fecha_creacion at time zone 'America/Bogota'), 'YYYY-MM-DD') as periodo,
                     count(*)::integer as total,
                     count(*) filter (where p.estado_pago = 'APROBADO')::integer as aprobados,
                     count(*) filter (where p.estado_pago = 'RECHAZADO')::integer as rechazados,
                     count(*) filter (where p.estado_pago = 'PENDIENTE')::integer as pendientes,
                     coalesce(sum(p.valor) filter (where p.estado_pago = 'APROBADO'), 0) as valor_aprobado
                from app.pasarela_pagos_filtrados(p_filtros) p group by 1) s
    ), '[]'::jsonb),
    'granularidad', coalesce(p_filtros ->> 'granularidad', 'dia')
  );
end
$$;

-- Historial de transacciones, paginado (máximo 100 por página).
create function public.pasarela_panel_listar(p_filtros jsonb default '{}', p_pagina integer default 1, p_limite integer default 20)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_limite integer := least(100, greatest(1, coalesce(p_limite, 20)));
  v_pagina integer := greatest(1, coalesce(p_pagina, 1));
  v_total integer;
  v_items jsonb;
begin
  perform app.exigir_rol(array['gerencia']::public.rol_app[]);
  select count(*)::integer into v_total from app.pasarela_pagos_filtrados(p_filtros);
  select coalesce(jsonb_agg(app.pasarela_dto(t.id_transaccion) order by p.fecha_creacion desc, p.id_pago), '[]'::jsonb)
    into v_items
    from (select * from app.pasarela_pagos_filtrados(p_filtros) x
           order by x.fecha_creacion desc, x.id_pago
           limit v_limite offset (v_pagina - 1) * v_limite) p
    join public.pasarela_transacciones t on t.id_pago = p.id_pago;
  return jsonb_build_object('items', v_items, 'total', v_total, 'pagina', v_pagina, 'limite', v_limite,
    'paginas', greatest(1, ceil(v_total::numeric / v_limite)::integer));
end
$$;

-- Detalle con historial de estados, idempotencia (intentos) y el pedido de la tienda, si lo hay.
create function public.pasarela_panel_detalle(p_id uuid)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_dto jsonb;
begin
  perform app.exigir_rol(array['gerencia']::public.rol_app[]);
  v_dto := app.pasarela_dto(p_id);
  if v_dto is null then
    raise exception 'no_encontrado' using errcode = 'P0002';
  end if;
  perform app.pasarela_auditar('pago_consultado', p_id::text, null);
  return v_dto || jsonb_build_object(
    'historial', coalesce((
      select jsonb_agg(jsonb_build_object('estado_anterior', h.estado_anterior, 'estado_nuevo', h.estado_nuevo,
               'descripcion', h.descripcion, 'usuario_responsable', h.usuario_responsable,
               'fecha_evento', app.pasarela_iso(h.fecha_evento)) order by h.fecha_evento, h.id_evento)
        from public.pasarela_historial h where h.id_transaccion = p_id
    ), '[]'::jsonb),
    'idempotencia', (
      select jsonb_build_object('estado', i.estado, 'intentos', i.intentos,
               'fecha_creacion', app.pasarela_iso(i.fecha_creacion), 'fecha_finalizacion', app.pasarela_iso(i.fecha_finalizacion),
               'fecha_expiracion', app.pasarela_iso(i.fecha_expiracion),
               'detalle_intentos', coalesce((
                 select jsonb_agg(jsonb_build_object('numero', a.numero_intento, 'resultado', a.resultado,
                          'codigo_http', a.codigo_http, 'detalle', a.detalle_error) order by a.numero_intento)
                   from public.pasarela_idempotencia_intentos a where a.id_idempotencia = i.id), '[]'::jsonb))
        from public.pasarela_idempotencia i where i.id_transaccion = p_id
    ),
    'pedido', (
      select jsonb_build_object('codigo', s.codigo, 'estado_pago', s.estado_pago)
        from public.solicitudes s where s.pago_id_transaccion = p_id
    )
  );
end
$$;

-- Cancelar un pago pendiente. Idempotente; cualquier otro estado no se cancela (los reembolsos no están en alcance).
create function public.pasarela_panel_cancelar(p_id uuid)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_rol public.rol_app := app.exigir_rol(array['gerencia']::public.rol_app[]);
  v_r jsonb;
begin
  v_r := app.pasarela_aplicar_evento(p_id, 'CANCELADO', 'CANCELADO', 'Cancelado por solicitud', 'panel:' || v_rol::text);
  if not (v_r ->> 'aplicado')::boolean and v_r ->> 'motivo' <> 'ya_aplicado' then
    raise exception 'cancelacion_no_permitida' using errcode = '22023';
  end if;
  perform app.pasarela_auditar('pago_cancelado', p_id::text, v_r);
  return app.pasarela_dto(p_id);
end
$$;

-- Simular la confirmación del proveedor para un pago pendiente (equivale a recibir su webhook).
create function public.pasarela_panel_confirmar(p_id uuid, p_resultado text)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_rol public.rol_app := app.exigir_rol(array['gerencia']::public.rol_app[]);
  v_r jsonb;
begin
  if p_resultado is null or p_resultado not in ('APROBADO', 'RECHAZADO') then
    raise exception 'datos_invalidos' using errcode = '22023';
  end if;
  v_r := app.pasarela_aplicar_evento(p_id, p_resultado, case p_resultado when 'APROBADO' then 'SIM_00' else 'SIM_51' end,
    'Confirmación asíncrona (simulada): ' || p_resultado, 'panel:' || v_rol::text);
  if not (v_r ->> 'aplicado')::boolean and v_r ->> 'motivo' <> 'ya_aplicado' then
    raise exception 'transicion_invalida' using errcode = '22023';
  end if;
  perform app.pasarela_auditar('pago_confirmado_simulado', p_id::text, v_r);
  return app.pasarela_dto(p_id);
end
$$;

-- 8. Analítica (Power BI y exportación CSV): sin nombre, correo ni teléfono. Zona horaria: America/Bogota.
create view public.pasarela_analitica_pagos with (security_invoker = true) as
select
  p.id_pago,
  t.id_transaccion,
  p.referencia_pago,
  p.metodo_pago,
  p.moneda,
  p.valor as valor_solicitado,
  case when p.estado_pago = 'APROBADO' then p.valor else 0 end as valor_aprobado,
  p.estado_pago,
  (p.estado_pago = 'APROBADO')::integer as es_aprobado,
  (p.estado_pago = 'RECHAZADO')::integer as es_rechazado,
  (p.estado_pago = 'PENDIENTE')::integer as es_pendiente,
  (p.estado_pago = 'EN_PROCESO')::integer as es_en_proceso,
  (p.estado_pago = 'CANCELADO')::integer as es_cancelado,
  (p.estado_pago = 'ERROR')::integer as es_error,
  p.fecha_creacion,
  (p.fecha_creacion at time zone 'America/Bogota')::date as fecha,
  extract(year from p.fecha_creacion at time zone 'America/Bogota')::integer as anio,
  extract(month from p.fecha_creacion at time zone 'America/Bogota')::integer as mes,
  extract(week from p.fecha_creacion at time zone 'America/Bogota')::integer as semana_iso,
  extract(isodow from p.fecha_creacion at time zone 'America/Bogota')::integer as dia_semana,
  extract(hour from p.fecha_creacion at time zone 'America/Bogota')::integer as hora,
  t.fecha_procesamiento,
  t.duracion_ms,
  t.proveedor,
  t.codigo_respuesta,
  coalesce(i.intentos, 1) as intentos
from public.pasarela_pagos p
left join public.pasarela_transacciones t on t.id_pago = p.id_pago
left join public.pasarela_idempotencia i on i.id_transaccion = t.id_transaccion;

create view public.pasarela_kpis_diarios with (security_invoker = true) as
select date_trunc('day', fecha_creacion at time zone 'America/Bogota')::date as periodo,
       count(*)::integer as pagos_solicitados, sum(es_aprobado)::integer as aprobados,
       sum(es_rechazado)::integer as rechazados, sum(es_pendiente)::integer as pendientes,
       sum(es_en_proceso)::integer as en_proceso, sum(es_cancelado)::integer as cancelados,
       sum(es_error)::integer as con_error,
       sum(valor_solicitado) as valor_solicitado, sum(valor_aprobado) as valor_aprobado,
       round(100.0 * sum(es_aprobado) / nullif(count(*), 0), 2) as tasa_aprobacion_pct,
       round(100.0 * sum(es_rechazado) / nullif(count(*), 0), 2) as tasa_rechazo_pct,
       round(avg(duracion_ms))::integer as tiempo_promedio_ms
from public.pasarela_analitica_pagos group by 1;

create view public.pasarela_kpis_semanales with (security_invoker = true) as
select date_trunc('week', fecha_creacion at time zone 'America/Bogota')::date as periodo,
       count(*)::integer as pagos_solicitados, sum(es_aprobado)::integer as aprobados,
       sum(es_rechazado)::integer as rechazados, sum(es_pendiente)::integer as pendientes,
       sum(es_en_proceso)::integer as en_proceso, sum(es_cancelado)::integer as cancelados,
       sum(es_error)::integer as con_error,
       sum(valor_solicitado) as valor_solicitado, sum(valor_aprobado) as valor_aprobado,
       round(100.0 * sum(es_aprobado) / nullif(count(*), 0), 2) as tasa_aprobacion_pct,
       round(100.0 * sum(es_rechazado) / nullif(count(*), 0), 2) as tasa_rechazo_pct,
       round(avg(duracion_ms))::integer as tiempo_promedio_ms
from public.pasarela_analitica_pagos group by 1;

create view public.pasarela_kpis_mensuales with (security_invoker = true) as
select date_trunc('month', fecha_creacion at time zone 'America/Bogota')::date as periodo,
       count(*)::integer as pagos_solicitados, sum(es_aprobado)::integer as aprobados,
       sum(es_rechazado)::integer as rechazados, sum(es_pendiente)::integer as pendientes,
       sum(es_en_proceso)::integer as en_proceso, sum(es_cancelado)::integer as cancelados,
       sum(es_error)::integer as con_error,
       sum(valor_solicitado) as valor_solicitado, sum(valor_aprobado) as valor_aprobado,
       round(100.0 * sum(es_aprobado) / nullif(count(*), 0), 2) as tasa_aprobacion_pct,
       round(100.0 * sum(es_rechazado) / nullif(count(*), 0), 2) as tasa_rechazo_pct,
       round(avg(duracion_ms))::integer as tiempo_promedio_ms
from public.pasarela_analitica_pagos group by 1;

create view public.pasarela_kpis_metodo_pago with (security_invoker = true) as
select metodo_pago,
       count(*)::integer as pagos_solicitados, sum(es_aprobado)::integer as aprobados,
       sum(es_rechazado)::integer as rechazados, sum(es_pendiente)::integer as pendientes,
       sum(valor_solicitado) as valor_solicitado, sum(valor_aprobado) as valor_aprobado,
       round(100.0 * sum(es_aprobado) / nullif(count(*), 0), 2) as tasa_aprobacion_pct,
       round(avg(duracion_ms))::integer as tiempo_promedio_ms
from public.pasarela_analitica_pagos group by 1;

create view public.pasarela_kpis_generales with (security_invoker = true) as
select count(*)::integer as pagos_solicitados,
       coalesce(sum(es_aprobado), 0)::integer as aprobados,
       coalesce(sum(es_rechazado), 0)::integer as rechazados,
       coalesce(sum(es_pendiente), 0)::integer as pendientes,
       coalesce(sum(valor_solicitado), 0) as valor_solicitado,
       coalesce(sum(valor_aprobado), 0) as valor_aprobado,
       round(100.0 * sum(es_aprobado) / nullif(count(*), 0), 2) as tasa_aprobacion_pct,
       round(100.0 * sum(es_rechazado) / nullif(count(*), 0), 2) as tasa_rechazo_pct,
       round(100.0 * sum(es_aprobado) / nullif(sum(es_aprobado) + sum(es_rechazado), 0), 2) as tasa_aprobacion_resueltos_pct,
       round(avg(duracion_ms))::integer as tiempo_promedio_ms
from public.pasarela_analitica_pagos;

revoke all on public.pasarela_analitica_pagos, public.pasarela_kpis_diarios, public.pasarela_kpis_semanales,
  public.pasarela_kpis_mensuales, public.pasarela_kpis_metodo_pago, public.pasarela_kpis_generales
from public, anon, authenticated;

-- Exportación para CSV (máximo 5000 filas), auditada.
create function public.pasarela_panel_exportar(p_filtros jsonb default '{}')
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_filas jsonb;
begin
  perform app.exigir_rol(array['gerencia']::public.rol_app[]);
  select coalesce(jsonb_agg(jsonb_build_object(
           'id_transaccion', v.id_transaccion, 'referencia_pago', v.referencia_pago, 'fecha', v.fecha, 'hora', v.hora,
           'metodo_pago', v.metodo_pago, 'estado_pago', v.estado_pago, 'moneda', v.moneda,
           'valor_solicitado', v.valor_solicitado, 'valor_aprobado', v.valor_aprobado,
           'duracion_ms', v.duracion_ms, 'codigo_respuesta', v.codigo_respuesta, 'intentos', v.intentos,
           'proveedor', v.proveedor, 'fecha_creacion', app.pasarela_iso(v.fecha_creacion)
         ) order by v.fecha_creacion desc), '[]'::jsonb)
    into v_filas
    from (select a.* from public.pasarela_analitica_pagos a
           where a.id_pago in (select f.id_pago from app.pasarela_pagos_filtrados(p_filtros) f)
           order by a.fecha_creacion desc limit 5000) v;
  perform app.pasarela_auditar('exportacion_csv', 'pasarela_analitica_pagos',
    jsonb_build_object('filtros', coalesce(p_filtros, '{}'::jsonb), 'filas', jsonb_array_length(v_filas)));
  return v_filas;
end
$$;

-- 9. El panel de pedidos ve el número de transacción de la pasarela ---------------------------------
create or replace function public.panel_pago(p_id uuid)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_rol public.rol_app := app.exigir_rol(array['asesor', 'coordinadora']::public.rol_app[]);
begin
  perform app.exigir_acceso_solicitud(p_id, v_rol);
  return (
    select jsonb_build_object(
      'metodo_pago', s.metodo_pago, 'estado_pago', s.estado_pago, 'precio_modo', s.precio_modo,
      'descuento_auto_pct', s.descuento_auto_pct, 'descuento_auto_tipo', s.descuento_auto_tipo,
      'pago_id_transaccion', s.pago_id_transaccion
    )
    from public.solicitudes s where s.id = p_id
  );
end
$$;

-- 10. Permisos ---------------------------------------------------------------------------------------
-- Ya nadie aprueba un pago sin pasar por la pasarela.
revoke execute on function public.simular_pago(text, boolean) from service_role;

revoke all on function
  app.pasarela_iso(timestamptz), app.pasarela_pct(numeric, numeric),
  app.pasarela_cuerpo_error(text, text, boolean, jsonb), app.pasarela_resultado_error(integer, text, text, jsonb),
  app.pasarela_puede(text, text), app.pasarela_validar(jsonb), app.pasarela_dto(uuid),
  app.pasarela_anotar(uuid, text, text, text, text), app.pasarela_auditar(text, text, jsonb, text),
  app.pasarela_fijar_estado(uuid, text, text, text, text, integer, jsonb, boolean),
  app.pasarela_simular(uuid, text, integer), app.pasarela_intentar(uuid, text, text),
  app.pasarela_procesar(text, jsonb, text), app.pasarela_aplicar_evento(uuid, text, text, text, text),
  app.pasarela_filtros(jsonb), app.pasarela_pagos_filtrados(jsonb),
  public.pasarela_crear_pago(text, jsonb), public.pasarela_pagar_pedido(text, text, text),
  public.pasarela_panel_resumen(jsonb), public.pasarela_panel_listar(jsonb, integer, integer),
  public.pasarela_panel_detalle(uuid), public.pasarela_panel_cancelar(uuid),
  public.pasarela_panel_confirmar(uuid, text), public.pasarela_panel_exportar(jsonb)
from public, anon, authenticated;

grant execute on function
  public.pasarela_crear_pago(text, jsonb),
  public.pasarela_pagar_pedido(text, text, text)
to service_role;

grant execute on function
  public.pasarela_panel_resumen(jsonb),
  public.pasarela_panel_listar(jsonb, integer, integer),
  public.pasarela_panel_detalle(uuid),
  public.pasarela_panel_cancelar(uuid),
  public.pasarela_panel_confirmar(uuid, text),
  public.pasarela_panel_exportar(jsonb)
to authenticated;

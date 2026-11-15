-- 09 · Tienda: clientes registrados, pago, precio mayorista, bono de bienvenida y gestión del dueño.
-- Cambia dos reglas del piloto original: ahora hay registro público de clientes y un pago en línea SIMULADO.
-- El personal interno sigue creándose solo por script y con MFA. El pago simulado no mueve dinero.

create table public.clientes (
  user_id uuid primary key references auth.users (id) on delete cascade,
  nombre text not null check (char_length(nombre) between 2 and 100),
  telefono text not null check (telefono ~ '^\+?[0-9]{7,15}$'),
  tipo public.tipo_cliente not null,
  version_aviso text not null check (char_length(version_aviso) <= 20),
  autoriza_datos_at timestamptz not null default now(),
  autoriza_marketing boolean not null default false,
  bienvenida_usada boolean not null default false,
  creado_at timestamptz not null default now()
);
alter table public.clientes enable row level security;

alter table public.solicitudes
  add column cliente_id uuid references auth.users (id) on delete set null,
  add column metodo_pago text check (metodo_pago in ('contra_entrega', 'pago_simulado')),
  add column estado_pago text not null default 'no_aplica'
    check (estado_pago in ('no_aplica', 'al_entregar', 'pendiente', 'aprobado_simulado', 'rechazado_simulado')),
  add column precio_modo text not null default 'detal' check (precio_modo in ('detal', 'mayorista')),
  add column descuento_auto_pct numeric(5, 2) not null default 0 check (descuento_auto_pct between 0 and 100),
  add column descuento_auto_tipo text check (descuento_auto_tipo in ('mayorista', 'bienvenida'));
create index solicitudes_cliente_idx on public.solicitudes (cliente_id);

-- El dueño hereda los permisos operativos, sin pasar por el trigger exclusivo de descuentos.
create or replace function app.exigir_rol(p_roles public.rol_app[])
returns public.rol_app
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_rol public.rol_app := app.rol_actual();
begin
  if v_rol = 'dueno' and not ('dueno' = any (p_roles)) then
    v_rol := case
      when 'coordinadora' = any (p_roles) then 'coordinadora'::public.rol_app
      when 'bodega' = any (p_roles) then 'bodega'::public.rol_app
      when 'gerencia' = any (p_roles) then 'gerencia'::public.rol_app
      else null
    end;
  end if;
  if v_rol is null or not (v_rol = any (p_roles)) then
    raise exception 'no_autorizado' using errcode = '42501';
  end if;
  return v_rol;
end
$$;

create or replace function app.auditar()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_anterior jsonb;
  v_nuevo jsonb;
begin
  if tg_op <> 'INSERT' then v_anterior := to_jsonb(old); end if;
  if tg_op <> 'DELETE' then v_nuevo := to_jsonb(new); end if;

  if tg_table_name in ('solicitud_contacto', 'clientes') then
    if v_anterior is not null then
      v_anterior := v_anterior
        || jsonb_build_object('telefono', app.enmascarar_telefono(v_anterior ->> 'telefono'), 'nombre', '***');
    end if;
    if v_nuevo is not null then
      v_nuevo := v_nuevo
        || jsonb_build_object('telefono', app.enmascarar_telefono(v_nuevo ->> 'telefono'), 'nombre', '***');
    end if;
  end if;

  insert into public.audit_log (tabla, registro_id, accion, actor, actor_rol, valor_anterior, valor_nuevo)
  values (
    tg_table_name,
    coalesce(v_nuevo, v_anterior) ->> tg_argv[0],
    tg_op,
    (select auth.uid()),
    coalesce(
      (select ur.rol::text from public.user_roles ur where ur.user_id = (select auth.uid())),
      'sistema'
    ),
    v_anterior,
    v_nuevo
  );
  return null;
end
$$;

create trigger auditar after insert or update or delete on public.clientes
  for each row execute function app.auditar('user_id');

-- Suma los descuentos automáticos y el aprobado por la coordinadora, sin superar el subtotal.
create or replace function app.recalcular_totales(p_solicitud uuid)
returns void
language plpgsql set search_path = ''
as $$
declare
  v_subtotal bigint;
  v_aprobado numeric;
  v_auto numeric;
  v_descuento bigint;
begin
  select coalesce(sum(i.cantidad::bigint * i.precio_unitario_cop), 0)
    into v_subtotal
  from public.solicitud_items i where i.solicitud_id = p_solicitud;

  select d.porcentaje into v_aprobado
  from public.descuentos d
  where d.solicitud_id = p_solicitud and d.estado = 'aprobado';

  select s.descuento_auto_pct into v_auto from public.solicitudes s where s.id = p_solicitud;

  v_descuento := round(v_subtotal * least(100, coalesce(v_aprobado, 0) + coalesce(v_auto, 0)) / 100);

  update public.solicitudes
     set subtotal_cop = v_subtotal,
         descuento_cop = v_descuento,
         total_cop = v_subtotal - v_descuento
   where id = p_solicitud;
end
$$;

-- p_cliente lo fija el servidor a partir de la sesión verificada; nunca sale del payload.
drop function public.crear_solicitud_publica(jsonb);
drop function app.crear_solicitud(jsonb, public.canal_solicitud, uuid);

create function app.crear_solicitud(
  p jsonb,
  p_canal public.canal_solicitud,
  p_asesor uuid,
  p_cliente uuid default null
)
returns jsonb
language plpgsql set search_path = ''
as $$
declare
  v_id uuid;
  v_codigo text;
  v_nombre text := btrim(coalesce(p ->> 'nombre', ''));
  v_telefono text := regexp_replace(coalesce(p ->> 'telefono', ''), '[[:space:]()-]', '', 'g');
  v_vehiculo text := btrim(coalesce(p ->> 'vehiculo', ''));
  v_tipo text := p ->> 'tipo_cliente';
  v_cmp text := nullif(p ->> 'campana', '');
  v_metodo text := p ->> 'metodo_pago';
  v_items jsonb := p -> 'items';
  v_item jsonb;
  v_total bigint;
  v_unidades integer;
  v_es_cliente boolean := false;
  v_pct numeric := 0;
  v_tipo_auto text;
  v_modo text := 'detal';
begin
  if (p -> 'autoriza_datos') is distinct from 'true'::jsonb
     or (p ->> 'version_aviso') is distinct from app.version_aviso() then
    raise exception 'datos_invalidos' using errcode = 'P0001';
  end if;
  if char_length(v_nombre) not between 2 and 100
     or v_telefono !~ '^\+?[0-9]{7,15}$'
     or char_length(v_vehiculo) not between 2 and 120
     or v_tipo is null or v_tipo not in ('taller', 'particular')
     or (v_cmp is not null and v_cmp !~ '^[A-Za-z0-9_-]{1,40}$')
     or (v_metodo is not null and v_metodo not in ('contra_entrega', 'pago_simulado'))
     or (p_canal = 'web' and v_metodo is null)
     or jsonb_typeof(v_items) is distinct from 'array'
     or jsonb_array_length(v_items) not between 1 and 20 then
    raise exception 'datos_invalidos' using errcode = 'P0001';
  end if;

  for v_item in select value from jsonb_array_elements(v_items) loop
    if jsonb_typeof(v_item -> 'cantidad') is distinct from 'number'
       or (v_item ->> 'cantidad') !~ '^[0-9]{1,2}$'
       or (v_item ->> 'cantidad')::integer not between 1 and 99
       or not exists (
         select 1 from public.productos pr where pr.sku = v_item ->> 'sku' and pr.activo
       ) then
      raise exception 'datos_invalidos' using errcode = 'P0001';
    end if;
  end loop;

  if (select count(*) from jsonb_array_elements(v_items) e)
     <> (select count(distinct e ->> 'sku') from jsonb_array_elements(v_items) e) then
    raise exception 'datos_invalidos' using errcode = 'P0001';
  end if;

  select sum((e ->> 'cantidad')::integer) into v_unidades from jsonb_array_elements(v_items) e;

  if p_cliente is not null then
    v_es_cliente := exists (select 1 from public.clientes c where c.user_id = p_cliente);
  end if;

  -- Mayorista: cliente registrado, botón activo y más de 24 unidades. No se acumula con el bono.
  if v_es_cliente and (p -> 'modo_mayorista') is not distinct from 'true'::jsonb and v_unidades > 24 then
    v_pct := 20;
    v_tipo_auto := 'mayorista';
    v_modo := 'mayorista';
  elsif v_es_cliente then
    update public.clientes set bienvenida_usada = true
     where user_id = p_cliente and not bienvenida_usada;
    if found then
      v_pct := 5;
      v_tipo_auto := 'bienvenida';
    end if;
  end if;

  v_codigo := app.generar_codigo();

  insert into public.solicitudes (
    codigo, canal, tipo_cliente, vehiculo, campana_origen, asesor_id, es_demo,
    cliente_id, metodo_pago, estado_pago, precio_modo, descuento_auto_pct, descuento_auto_tipo
  )
  values (
    v_codigo, p_canal, v_tipo::public.tipo_cliente, v_vehiculo, v_cmp, p_asesor, true,
    case when v_es_cliente then p_cliente end, v_metodo,
    case v_metodo when 'contra_entrega' then 'al_entregar' when 'pago_simulado' then 'pendiente' else 'no_aplica' end,
    v_modo, v_pct, v_tipo_auto
  )
  returning id into v_id;

  insert into public.solicitud_contacto (solicitud_id, nombre, telefono)
  values (v_id, v_nombre, v_telefono);

  insert into public.solicitud_items (solicitud_id, sku, cantidad, precio_unitario_cop)
  select v_id, e ->> 'sku', (e ->> 'cantidad')::integer, 1
  from jsonb_array_elements(v_items) e;

  insert into public.consentimientos (solicitud_id, tipo, otorgado, version_aviso)
  values
    (v_id, 'tratamiento_datos', true, app.version_aviso()),
    (v_id, 'marketing', (p -> 'autoriza_marketing') is not distinct from 'true'::jsonb, app.version_aviso());

  perform app.recalcular_totales(v_id);

  select s.total_cop into v_total from public.solicitudes s where s.id = v_id;
  return jsonb_build_object(
    'id', v_id, 'codigo', v_codigo, 'total_cop', v_total,
    'descuento_tipo', v_tipo_auto, 'descuento_pct', v_pct, 'metodo_pago', v_metodo
  );
end
$$;

create function public.crear_solicitud_publica(p jsonb, p_cliente uuid default null)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
begin
  return app.crear_solicitud(p, 'web', null, p_cliente);
end
$$;

-- Pasarela simulada: el código aleatorio identifica la solicitud y solo cambia un pago pendiente.
create function public.simular_pago(p_codigo text, p_aprobar boolean)
returns boolean
language plpgsql security definer set search_path = ''
as $$
begin
  update public.solicitudes
     set estado_pago = case when p_aprobar then 'aprobado_simulado' else 'rechazado_simulado' end
   where codigo = upper(left(coalesce(p_codigo, ''), 32))
     and metodo_pago = 'pago_simulado'
     and estado_pago = 'pendiente';
  return found;
end
$$;

-- Cuentas de clientes. El personal interno no puede tener perfil de cliente.
create function public.cliente_registrar(p jsonb)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_nombre text := btrim(coalesce(p ->> 'nombre', ''));
  v_telefono text := regexp_replace(coalesce(p ->> 'telefono', ''), '[[:space:]()-]', '', 'g');
  v_tipo text := p ->> 'tipo';
begin
  if v_uid is null or exists (select 1 from public.user_roles ur where ur.user_id = v_uid) then
    raise exception 'no_autorizado' using errcode = '42501';
  end if;
  if (p -> 'autoriza_datos') is distinct from 'true'::jsonb
     or (p ->> 'version_aviso') is distinct from app.version_aviso()
     or char_length(v_nombre) not between 2 and 100
     or v_telefono !~ '^\+?[0-9]{7,15}$'
     or v_tipo is null or v_tipo not in ('taller', 'particular') then
    raise exception 'datos_invalidos' using errcode = 'P0001';
  end if;
  insert into public.clientes (user_id, nombre, telefono, tipo, version_aviso, autoriza_marketing)
  values (
    v_uid, v_nombre, v_telefono, v_tipo::public.tipo_cliente, app.version_aviso(),
    (p -> 'autoriza_marketing') is not distinct from 'true'::jsonb
  )
  on conflict (user_id) do nothing;
end
$$;

create function public.cliente_perfil()
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'nombre', c.nombre, 'telefono', c.telefono, 'tipo', c.tipo, 'bienvenida_usada', c.bienvenida_usada
  )
  from public.clientes c where c.user_id = (select auth.uid())
$$;

create function public.cliente_mis_pedidos()
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if v_uid is null or not exists (select 1 from public.clientes c where c.user_id = v_uid) then
    raise exception 'no_autorizado' using errcode = '42501';
  end if;
  return (
    select coalesce(jsonb_agg(jsonb_build_object(
      'codigo', s.codigo, 'estado', s.estado, 'recibida_at', s.recibida_at, 'total_cop', s.total_cop,
      'metodo_pago', s.metodo_pago, 'estado_pago', s.estado_pago, 'descuento_auto_tipo', s.descuento_auto_tipo,
      'items', (
        select coalesce(jsonb_agg(jsonb_build_object('producto', p.nombre, 'cantidad', i.cantidad) order by p.nombre), '[]'::jsonb)
        from public.solicitud_items i join public.productos p on p.sku = i.sku
        where i.solicitud_id = s.id
      )
    ) order by s.recibida_at desc), '[]'::jsonb)
    from public.solicitudes s where s.cliente_id = v_uid
  );
end
$$;

create function public.panel_pago(p_id uuid)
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
      'descuento_auto_pct', s.descuento_auto_pct, 'descuento_auto_tipo', s.descuento_auto_tipo
    )
    from public.solicitudes s where s.id = p_id
  );
end
$$;

-- Gestión del dueño. Los productos no se borran (hay pedidos que los referencian): se desactivan.
create function public.dueno_productos()
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform app.exigir_rol(array['dueno']::public.rol_app[]);
  return (
    select coalesce(jsonb_agg(jsonb_build_object(
      'sku', p.sku, 'nombre', p.nombre, 'categoria', p.categoria, 'precio_cop', p.precio_cop,
      'marca', p.marca, 'referencia', p.referencia, 'especificacion', p.especificacion,
      'compatibilidad_texto', p.compatibilidad_texto, 'garantia_meses', p.garantia_meses,
      'stock_minimo', p.stock_minimo, 'ubicacion', p.ubicacion, 'activo', p.activo,
      'saldo', (select coalesce(sum(m.cantidad), 0) from public.movimientos_stock m where m.sku = p.sku)
    ) order by p.sku), '[]'::jsonb)
    from public.productos p
  );
end
$$;

create function public.dueno_guardar_producto(p jsonb)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_sku text := upper(btrim(coalesce(p ->> 'sku', '')));
  v_nuevo boolean;
begin
  perform app.exigir_rol(array['dueno']::public.rol_app[]);
  if v_sku !~ '^[A-Z]{2}-[0-9]{3}$'
     or coalesce(p ->> 'precio_cop', '') !~ '^[0-9]{1,9}$'
     or coalesce(p ->> 'garantia_meses', '') !~ '^[0-9]{1,3}$'
     or coalesce(p ->> 'stock_minimo', '') !~ '^[0-9]{1,6}$'
     or char_length(btrim(coalesce(p ->> 'nombre', ''))) < 2
     or char_length(btrim(coalesce(p ->> 'referencia', ''))) < 2 then
    raise exception 'datos_invalidos' using errcode = 'P0001';
  end if;

  v_nuevo := not exists (select 1 from public.productos x where x.sku = v_sku);

  insert into public.productos (
    sku, nombre, categoria, precio_cop, marca, referencia, compatibilidad_texto,
    especificacion, garantia_meses, stock_minimo, ubicacion
  ) values (
    v_sku, btrim(p ->> 'nombre'), btrim(coalesce(p ->> 'categoria', 'General')), (p ->> 'precio_cop')::integer,
    btrim(coalesce(p ->> 'marca', 'Sin marca')), btrim(p ->> 'referencia'),
    coalesce(nullif(btrim(p ->> 'compatibilidad_texto'), ''), 'Confirmar con asesor'),
    coalesce(nullif(btrim(p ->> 'especificacion'), ''), 'Sin especificación'),
    (p ->> 'garantia_meses')::integer, (p ->> 'stock_minimo')::integer,
    coalesce(nullif(btrim(p ->> 'ubicacion'), ''), 'Por asignar')
  )
  on conflict (sku) do update set
    nombre = excluded.nombre, categoria = excluded.categoria, precio_cop = excluded.precio_cop,
    marca = excluded.marca, referencia = excluded.referencia,
    compatibilidad_texto = excluded.compatibilidad_texto, especificacion = excluded.especificacion,
    garantia_meses = excluded.garantia_meses, stock_minimo = excluded.stock_minimo, ubicacion = excluded.ubicacion;

  -- Un producto nuevo no tiene compatibilidad verificada: nunca se presenta como confirmada.
  if v_nuevo then
    insert into public.compatibilidades (sku, requiere_asesor) values (v_sku, true);
  end if;
end
$$;

create function public.dueno_producto_activo(p_sku text, p_activo boolean)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  perform app.exigir_rol(array['dueno']::public.rol_app[]);
  update public.productos set activo = p_activo where sku = p_sku;
  if not found then
    raise exception 'no_autorizado' using errcode = '42501';
  end if;
end
$$;

create policy "cliente lee su perfil" on public.clientes
  for select to authenticated using (user_id = (select auth.uid()));

revoke all on public.clientes from anon, authenticated;
grant select on public.clientes to authenticated;
grant select, insert, update, delete on public.clientes to service_role;

revoke all on function public.crear_solicitud_publica(jsonb, uuid) from public, anon, authenticated;
revoke all on function public.simular_pago(text, boolean) from public, anon, authenticated;
revoke all on function public.cliente_registrar(jsonb) from public, anon;
revoke all on function public.cliente_perfil() from public, anon;
revoke all on function public.cliente_mis_pedidos() from public, anon;
revoke all on function public.panel_pago(uuid) from public, anon;
revoke all on function public.dueno_productos() from public, anon;
revoke all on function public.dueno_guardar_producto(jsonb) from public, anon;
revoke all on function public.dueno_producto_activo(text, boolean) from public, anon;
revoke all on function app.crear_solicitud(jsonb, public.canal_solicitud, uuid, uuid) from public, anon, authenticated;

grant execute on function public.crear_solicitud_publica(jsonb, uuid), public.simular_pago(text, boolean) to service_role;
grant execute on function
  public.cliente_registrar(jsonb),
  public.cliente_perfil(),
  public.cliente_mis_pedidos(),
  public.panel_pago(uuid),
  public.dueno_productos(),
  public.dueno_guardar_producto(jsonb),
  public.dueno_producto_activo(text, boolean)
to authenticated;

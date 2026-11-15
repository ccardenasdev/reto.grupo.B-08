-- 04 · Operaciones del panel. Cada función exige rol con MFA y revisa pertenencia del registro.

create function app.exigir_acceso_solicitud(p_id uuid, p_rol public.rol_app)
returns void
language plpgsql stable set search_path = ''
as $$
begin
  if p_rol = 'coordinadora' then
    if exists (select 1 from public.solicitudes s where s.id = p_id) then return; end if;
  elsif p_rol = 'asesor' then
    if exists (
      select 1 from public.solicitudes s
      where s.id = p_id and (s.asesor_id is null or s.asesor_id = (select auth.uid()))
    ) then return; end if;
  end if;
  -- Mismo error si no existe o es ajeno: no revela qué identificadores son válidos.
  raise exception 'no_autorizado' using errcode = '42501';
end
$$;

create function public.panel_bandeja()
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_rol public.rol_app := app.exigir_rol(array['asesor', 'coordinadora']::public.rol_app[]);
  v_uid uuid := (select auth.uid());
begin
  return (
    select coalesce(jsonb_agg(f order by f.recibida_at desc), '[]'::jsonb)
    from (
      select
        s.id, s.codigo, s.estado, s.canal, s.tipo_cliente, s.vehiculo, s.asesor_id,
        (s.asesor_id = v_uid) as asignada_a_mi,
        (select ur.nombre_visible from public.user_roles ur where ur.user_id = s.asesor_id) as asesor_nombre,
        s.recibida_at, s.primera_respuesta_at, s.precio_enviado_at, s.total_cop, s.es_demo,
        c.nombre,
        case when v_rol = 'asesor' and s.asesor_id = v_uid then c.telefono
             else app.enmascarar_telefono(c.telefono) end as telefono,
        round(extract(epoch from coalesce(s.precio_enviado_at, now()) - s.recibida_at) / 3600, 2) as horas,
        (s.precio_enviado_at is null and s.estado <> 'perdida' and now() - s.recibida_at > interval '4 hours') as alerta_4h
      from public.solicitudes s
      join public.solicitud_contacto c on c.solicitud_id = s.id
      where v_rol = 'coordinadora' or s.asesor_id is null or s.asesor_id = v_uid
      order by s.recibida_at desc
      limit 200
    ) f
  );
end
$$;

create function public.panel_detalle(p_id uuid)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_rol public.rol_app := app.exigir_rol(array['asesor', 'coordinadora']::public.rol_app[]);
  v_uid uuid := (select auth.uid());
  v_res jsonb;
begin
  perform app.exigir_acceso_solicitud(p_id, v_rol);
  select jsonb_build_object(
    'id', s.id, 'codigo', s.codigo, 'estado', s.estado, 'canal', s.canal,
    'tipo_cliente', s.tipo_cliente, 'vehiculo', s.vehiculo, 'campana_origen', s.campana_origen,
    'asesor_id', s.asesor_id, 'asignada_a_mi', s.asesor_id = v_uid,
    'recibida_at', s.recibida_at, 'primera_respuesta_at', s.primera_respuesta_at,
    'precio_enviado_at', s.precio_enviado_at, 'motivo_perdida', s.motivo_perdida,
    'subtotal_cop', s.subtotal_cop, 'descuento_cop', s.descuento_cop, 'total_cop', s.total_cop,
    'nombre', c.nombre,
    'telefono', case when v_rol = 'asesor' and s.asesor_id = v_uid then c.telefono
                     else app.enmascarar_telefono(c.telefono) end,
    'items', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'id', i.id, 'sku', i.sku, 'producto', p.nombre, 'cantidad', i.cantidad,
        'precio_unitario_cop', i.precio_unitario_cop, 'disponible', i.disponible
      ) order by i.sku), '[]'::jsonb)
      from public.solicitud_items i join public.productos p on p.sku = i.sku
      where i.solicitud_id = s.id
    ),
    'descuentos', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'id', d.id, 'porcentaje', d.porcentaje, 'motivo', d.motivo, 'estado', d.estado,
        'solicitado_at', d.solicitado_at
      ) order by d.solicitado_at desc), '[]'::jsonb)
      from public.descuentos d where d.solicitud_id = s.id
    )
  ) into v_res
  from public.solicitudes s
  join public.solicitud_contacto c on c.solicitud_id = s.id
  where s.id = p_id;
  return v_res;
end
$$;

create function public.panel_tomar(p_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  perform app.exigir_rol(array['asesor']::public.rol_app[]);
  update public.solicitudes set asesor_id = (select auth.uid())
   where id = p_id and asesor_id is null;
  if not found then
    raise exception 'no_autorizado' using errcode = '42501';
  end if;
end
$$;

create function public.panel_asesores()
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform app.exigir_rol(array['coordinadora']::public.rol_app[]);
  return (
    select coalesce(jsonb_agg(jsonb_build_object('id', ur.user_id, 'nombre', ur.nombre_visible) order by ur.nombre_visible), '[]'::jsonb)
    from public.user_roles ur where ur.rol = 'asesor' and ur.activo
  );
end
$$;

create function public.panel_asignar(p_id uuid, p_asesor uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  perform app.exigir_rol(array['coordinadora']::public.rol_app[]);
  if not exists (select 1 from public.user_roles ur where ur.user_id = p_asesor and ur.rol = 'asesor' and ur.activo) then
    raise exception 'datos_invalidos' using errcode = 'P0001';
  end if;
  update public.solicitudes set asesor_id = p_asesor where id = p_id;
  if not found then
    raise exception 'no_autorizado' using errcode = '42501';
  end if;
end
$$;

create function public.panel_cambiar_estado(
  p_id uuid,
  p_estado public.estado_solicitud,
  p_motivo text default null
)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_rol public.rol_app := app.exigir_rol(array['asesor', 'coordinadora', 'bodega']::public.rol_app[]);
  v_sol public.solicitudes;
  v_motivo text := nullif(btrim(coalesce(p_motivo, '')), '');
begin
  select * into v_sol from public.solicitudes s where s.id = p_id for update;
  if not found then
    raise exception 'no_autorizado' using errcode = '42501';
  end if;

  if v_rol = 'asesor' and v_sol.asesor_id is distinct from (select auth.uid()) then
    raise exception 'no_autorizado' using errcode = '42501';
  end if;
  if v_rol in ('asesor', 'coordinadora') and p_estado not in ('en_revision', 'precio_enviado', 'aprobada', 'perdida') then
    raise exception 'no_autorizado' using errcode = '42501';
  end if;
  if v_rol = 'bodega' and p_estado not in ('alistada', 'en_ruta', 'entregada') then
    raise exception 'no_autorizado' using errcode = '42501';
  end if;

  if p_estado = 'perdida' and (v_motivo is null or char_length(v_motivo) not between 3 and 200) then
    raise exception 'motivo_obligatorio' using errcode = 'P0001';
  end if;

  if p_estado = 'alistada' then
    if exists (
      select 1 from public.solicitud_items i
      where i.solicitud_id = p_id and i.disponible is not true
    ) then
      raise exception 'items_sin_confirmar' using errcode = 'P0001';
    end if;
    insert into public.movimientos_stock (sku, cantidad, tipo, motivo, solicitud_id)
    select i.sku, -i.cantidad, 'salida', 'Alistamiento de solicitud ' || v_sol.codigo, p_id
    from public.solicitud_items i where i.solicitud_id = p_id;
  end if;

  update public.solicitudes
     set estado = p_estado,
         motivo_perdida = case when p_estado = 'perdida' then v_motivo else motivo_perdida end
   where id = p_id;
end
$$;

create function public.panel_registrar_solicitud(p jsonb, p_canal public.canal_solicitud)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
begin
  perform app.exigir_rol(array['asesor']::public.rol_app[]);
  if p_canal = 'web' then
    raise exception 'datos_invalidos' using errcode = 'P0001';
  end if;
  return app.crear_solicitud(p, p_canal, (select auth.uid()));
end
$$;

create function public.descuento_solicitar(p_id uuid, p_porcentaje numeric, p_motivo text)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_rol public.rol_app := app.exigir_rol(array['asesor', 'coordinadora']::public.rol_app[]);
begin
  perform app.exigir_acceso_solicitud(p_id, v_rol);
  if v_rol = 'asesor' and not exists (
    select 1 from public.solicitudes s where s.id = p_id and s.asesor_id = (select auth.uid())
  ) then
    raise exception 'no_autorizado' using errcode = '42501';
  end if;
  if not exists (
    select 1 from public.solicitudes s where s.id = p_id and s.estado in ('recibida', 'en_revision')
  ) then
    raise exception 'estado_no_permite_descuento' using errcode = 'P0001';
  end if;
  insert into public.descuentos (solicitud_id, porcentaje, motivo, solicitado_por)
  values (p_id, p_porcentaje, btrim(p_motivo), (select auth.uid()));
end
$$;

create function public.descuento_resolver(p_descuento uuid, p_aprobar boolean)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_solicitud uuid;
begin
  perform app.exigir_rol(array['coordinadora']::public.rol_app[]);
  update public.descuentos
     set estado = case when p_aprobar then 'aprobado'::public.estado_descuento else 'rechazado'::public.estado_descuento end,
         resuelto_por = (select auth.uid()),
         resuelto_at = now()
   where id = p_descuento and estado = 'solicitado'
   returning solicitud_id into v_solicitud;
  if v_solicitud is null then
    raise exception 'no_autorizado' using errcode = '42501';
  end if;
  perform app.recalcular_totales(v_solicitud);
end
$$;

create function public.descuentos_pendientes()
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform app.exigir_rol(array['coordinadora']::public.rol_app[]);
  return (
    select coalesce(jsonb_agg(jsonb_build_object(
      'id', d.id, 'solicitud_id', d.solicitud_id, 'codigo', s.codigo, 'porcentaje', d.porcentaje,
      'motivo', d.motivo, 'solicitado_at', d.solicitado_at, 'subtotal_cop', s.subtotal_cop
    ) order by d.solicitado_at), '[]'::jsonb)
    from public.descuentos d join public.solicitudes s on s.id = d.solicitud_id
    where d.estado = 'solicitado'
  );
end
$$;

-- Bodega: sin nombre, teléfono, vehículo ni código de seguimiento.
create function public.bodega_cola()
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform app.exigir_rol(array['bodega']::public.rol_app[]);
  return (
    select coalesce(jsonb_agg(f order by f.recibida_at), '[]'::jsonb)
    from (
      select
        s.id, left(s.id::text, 8) as referencia, s.estado, s.recibida_at,
        (
          select coalesce(jsonb_agg(jsonb_build_object(
            'id', i.id, 'sku', i.sku, 'producto', p.nombre, 'cantidad', i.cantidad,
            'disponible', i.disponible, 'ubicacion', p.ubicacion
          ) order by i.sku), '[]'::jsonb)
          from public.solicitud_items i join public.productos p on p.sku = i.sku
          where i.solicitud_id = s.id
        ) as items
      from public.solicitudes s
      where s.estado in ('recibida', 'en_revision', 'precio_enviado', 'aprobada', 'alistada', 'en_ruta')
    ) f
  );
end
$$;

create function public.bodega_confirmar_item(p_item uuid, p_disponible boolean)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  perform app.exigir_rol(array['bodega']::public.rol_app[]);
  update public.solicitud_items i
     set disponible = p_disponible,
         confirmado_por = (select auth.uid()),
         confirmado_at = now()
   where i.id = p_item
     and exists (
       select 1 from public.solicitudes s
       where s.id = i.solicitud_id and s.estado in ('recibida', 'en_revision', 'precio_enviado', 'aprobada')
     );
  if not found then
    raise exception 'no_autorizado' using errcode = '42501';
  end if;
end
$$;

create function public.bodega_stock()
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform app.exigir_rol(array['bodega', 'coordinadora']::public.rol_app[]);
  return (
    select coalesce(jsonb_agg(jsonb_build_object(
      'sku', p.sku, 'producto', p.nombre, 'ubicacion', p.ubicacion, 'minimo', p.stock_minimo,
      'saldo', (select coalesce(sum(m.cantidad), 0) from public.movimientos_stock m where m.sku = p.sku)
    ) order by p.sku), '[]'::jsonb)
    from public.productos p
  );
end
$$;

-- Cantidad positiva para entrada y salida; con signo para ajuste.
create function public.bodega_registrar_movimiento(
  p_sku text,
  p_cantidad integer,
  p_tipo public.tipo_movimiento,
  p_motivo text
)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_motivo text := btrim(coalesce(p_motivo, ''));
  v_cantidad integer := p_cantidad;
begin
  perform app.exigir_rol(array['bodega']::public.rol_app[]);
  if p_tipo = 'conteo_inicial' or p_cantidad is null or p_cantidad = 0
     or abs(p_cantidad) > 10000 or char_length(v_motivo) not between 3 and 200
     or (p_tipo in ('entrada', 'salida') and p_cantidad < 0) then
    raise exception 'datos_invalidos' using errcode = 'P0001';
  end if;
  if p_tipo = 'salida' then v_cantidad := -p_cantidad; end if;
  insert into public.movimientos_stock (sku, cantidad, tipo, motivo)
  values (p_sku, v_cantidad, p_tipo, v_motivo);
end
$$;

-- Gerencia: únicamente agregados, comparados con la línea base jul-sep 2026.
create function public.gerencia_indicadores()
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_res jsonb;
begin
  perform app.exigir_rol(array['gerencia']::public.rol_app[]);

  with base as (
    select
      s.estado, s.canal, s.campana_origen,
      s.estado in ('aprobada', 'alistada', 'en_ruta', 'entregada') as ganada,
      extract(epoch from s.precio_enviado_at - s.recibida_at) / 3600 as horas_precio
    from public.solicitudes s
  ), cerr as (
    select * from base where ganada or estado = 'perdida'
  )
  select jsonb_build_object(
    'linea_base', jsonb_build_object(
      'cotizaciones', 96, 'ganadas', 44, 'tasa_cierre', 46,
      'precio_4h_n', 39, 'precio_con_dato', 89, 'precio_4h_pct', 44,
      'mediana_horas', 4.8, 'cierre_con_4h', 77, 'cierre_mas_4h', 28,
      'consultas_sin_vincular', 73, 'productos_exactos', 0, 'productos_total', 12,
      'unidades_hoja', 284, 'unidades_fisicas', 127
    ),
    'piloto', jsonb_build_object(
      'solicitudes', (select count(*) from base),
      'cerradas', (select count(*) from cerr),
      'ganadas', (select count(*) from cerr where ganada),
      'tasa_cierre', (select round(100.0 * count(*) filter (where ganada) / nullif(count(*), 0), 1) from cerr),
      'con_precio', (select count(*) from base where horas_precio is not null),
      'precio_4h_n', (select count(*) from base where horas_precio <= 4),
      'precio_4h_pct', (select round(100.0 * count(*) filter (where horas_precio <= 4) / nullif(count(*) filter (where horas_precio is not null), 0), 1) from base),
      'mediana_horas', (select round((percentile_cont(0.5) within group (order by horas_precio))::numeric, 2) from base where horas_precio is not null),
      'cierre_con_4h', (select round(100.0 * count(*) filter (where ganada) / nullif(count(*), 0), 1) from cerr where horas_precio <= 4),
      'cierre_mas_4h', (select round(100.0 * count(*) filter (where ganada) / nullif(count(*), 0), 1) from cerr where horas_precio > 4),
      'por_canal', (select coalesce(jsonb_object_agg(c.canal, c.n), '{}'::jsonb) from (select canal, count(*) n from base group by canal) c),
      'por_campana', (select coalesce(jsonb_object_agg(c.campana, c.n), '{}'::jsonb) from (select coalesce(campana_origen, 'sin_campana') campana, count(*) n from base group by 1) c)
    ),
    'incluye_demo', true
  ) into v_res;
  return v_res;
end
$$;

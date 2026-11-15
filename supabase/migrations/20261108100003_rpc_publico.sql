-- 03 · Operaciones públicas. Solo las invocan las Edge Functions con service_role.

create function app.version_aviso()
returns text language sql immutable set search_path = ''
as $$ select 'v1-2026-11'::text $$;

-- Código de 12 caracteres (48 bits aleatorios de gen_random_uuid).
create function app.generar_codigo()
returns text language sql volatile set search_path = ''
as $$ select upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 12)) $$;

-- Núcleo único de creación. Lee campos explícitos: cualquier precio o total del payload se ignora.
create function app.crear_solicitud(
  p jsonb,
  p_canal public.canal_solicitud,
  p_asesor uuid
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
  v_items jsonb := p -> 'items';
  v_item jsonb;
  v_total bigint;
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

  v_codigo := app.generar_codigo();

  insert into public.solicitudes (codigo, canal, tipo_cliente, vehiculo, campana_origen, asesor_id, es_demo)
  values (v_codigo, p_canal, v_tipo::public.tipo_cliente, v_vehiculo, v_cmp, p_asesor, true)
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
  return jsonb_build_object('id', v_id, 'codigo', v_codigo, 'total_cop', v_total);
end
$$;

create function public.crear_solicitud_publica(p jsonb)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
begin
  return app.crear_solicitud(p, 'web', null);
end
$$;

-- Devuelve true si la petición está dentro del límite.
create function public.consumir_limite(p_clave text, p_max integer, p_ventana_seg integer)
returns boolean
language plpgsql security definer set search_path = ''
as $$
declare
  v_conteo integer;
begin
  insert into public.limites_peticiones as l (clave, ventana_inicio, conteo)
  values (p_clave, now(), 1)
  on conflict (clave) do update
    set conteo = case
          when l.ventana_inicio < now() - make_interval(secs => p_ventana_seg) then 1
          else l.conteo + 1
        end,
        ventana_inicio = case
          when l.ventana_inicio < now() - make_interval(secs => p_ventana_seg) then now()
          else l.ventana_inicio
        end
  returning conteo into v_conteo;
  return v_conteo <= p_max;
end
$$;

create function app.registrar_fallo(p_clave text)
returns void
language plpgsql set search_path = ''
as $$
begin
  insert into public.intentos_seguimiento as i (clave, fallos, primer_fallo, bloqueado_hasta)
  values (p_clave, 1, now(), null)
  on conflict (clave) do update
    set fallos = case when i.primer_fallo < now() - interval '15 minutes' then 1 else i.fallos + 1 end,
        primer_fallo = case when i.primer_fallo < now() - interval '15 minutes' then now() else i.primer_fallo end,
        bloqueado_hasta = case
          when i.primer_fallo >= now() - interval '15 minutes' and i.fallos + 1 >= 5
            then now() + interval '15 minutes'
          else null
        end;
end
$$;

-- Devuelve null ante cualquier fallo; la Edge Function responde el mismo error genérico.
create function public.consultar_seguimiento(p_codigo text, p_ultimos4 text, p_ip_hash text)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_codigo text := upper(left(coalesce(p_codigo, ''), 32));
  v_ultimos4 text := left(coalesce(p_ultimos4, ''), 4);
  v_clave_codigo text := 'cod:' || encode(sha256(convert_to(v_codigo, 'UTF8')), 'hex');
  v_clave_ip text := 'ip:' || left(coalesce(p_ip_hash, 'desconocida'), 80);
  v_id uuid;
  v_estado public.estado_solicitud;
  v_recibida timestamptz;
begin
  if exists (
    select 1 from public.intentos_seguimiento i
    where i.clave in (v_clave_codigo, v_clave_ip) and i.bloqueado_hasta > now()
  ) then
    return null;
  end if;

  select s.id, s.estado, s.recibida_at into v_id, v_estado, v_recibida
  from public.solicitudes s
  join public.solicitud_contacto c on c.solicitud_id = s.id
  where s.codigo = v_codigo
    and v_ultimos4 ~ '^[0-9]{4}$'
    and right(c.telefono, 4) = v_ultimos4;

  if v_id is null then
    perform app.registrar_fallo(v_clave_codigo);
    perform app.registrar_fallo(v_clave_ip);
    return null;
  end if;

  -- Solo se limpia la clave del código: limpiar la IP permitiría reiniciar el conteo con un código propio.
  delete from public.intentos_seguimiento where clave = v_clave_codigo;

  return jsonb_build_object(
    'estado', v_estado,
    'recibida_at', v_recibida,
    'items', (
      select coalesce(jsonb_agg(jsonb_build_object('producto', p.nombre, 'cantidad', i.cantidad) order by p.nombre), '[]'::jsonb)
      from public.solicitud_items i
      join public.productos p on p.sku = i.sku
      where i.solicitud_id = v_id
    )
  );
end
$$;

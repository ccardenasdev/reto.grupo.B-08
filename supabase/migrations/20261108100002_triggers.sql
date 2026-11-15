-- 02 · Identidad, tiempos sellados por la base, append-only y auditoría.

-- Devuelve el rol solo si la sesión pasó MFA (aal2) y el usuario está activo.
create function app.rol_actual()
returns public.rol_app
language sql stable security definer set search_path = ''
as $$
  select ur.rol
  from public.user_roles ur
  where ur.user_id = (select auth.uid())
    and ur.activo
    and coalesce((select auth.jwt()) ->> 'aal', '') = 'aal2'
$$;

create function app.exigir_rol(p_roles public.rol_app[])
returns public.rol_app
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_rol public.rol_app := app.rol_actual();
begin
  if v_rol is null or not (v_rol = any (p_roles)) then
    raise exception 'no_autorizado' using errcode = '42501';
  end if;
  return v_rol;
end
$$;

create function app.enmascarar_telefono(p_telefono text)
returns text
language sql immutable set search_path = ''
as $$ select '***-***-' || right(p_telefono, 4) $$;

-- Un usuario nunca modifica su propio rol, aunque obtenga permisos de escritura.
create function app.bloquear_autocambio_rol()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  if (select auth.uid()) is not null
     and (select auth.uid()) = coalesce(new.user_id, old.user_id) then
    raise exception 'no_autorizado' using errcode = '42501';
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end
$$;
create trigger user_roles_no_autocambio
  before insert or update or delete on public.user_roles
  for each row execute function app.bloquear_autocambio_rol();

-- Tiempos y máquina de estados. Ningún cliente puede escribir estos campos.
create function app.sellar_solicitud()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    new.estado := 'recibida';
    new.recibida_at := now();
    new.primera_respuesta_at := null;
    new.precio_enviado_at := null;
    return new;
  end if;

  new.recibida_at := old.recibida_at;
  new.primera_respuesta_at := old.primera_respuesta_at;
  new.precio_enviado_at := old.precio_enviado_at;

  if new.estado is distinct from old.estado then
    if not (
      (old.estado = 'recibida' and new.estado in ('en_revision', 'perdida'))
      or (old.estado = 'en_revision' and new.estado in ('precio_enviado', 'perdida'))
      or (old.estado = 'precio_enviado' and new.estado in ('aprobada', 'perdida'))
      or (old.estado = 'aprobada' and new.estado in ('alistada', 'perdida'))
      or (old.estado = 'alistada' and new.estado in ('en_ruta', 'entregada'))
      or (old.estado = 'en_ruta' and new.estado = 'entregada')
    ) then
      raise exception 'transicion_invalida' using errcode = 'P0001';
    end if;

    if old.primera_respuesta_at is null then
      new.primera_respuesta_at := now();
    end if;
    if new.estado = 'precio_enviado' and old.precio_enviado_at is null then
      new.precio_enviado_at := now();
    end if;
  end if;
  return new;
end
$$;
create trigger solicitudes_sellar
  before insert or update on public.solicitudes
  for each row execute function app.sellar_solicitud();

-- El precio de cada ítem sale siempre del catálogo; nunca del llamante.
create function app.fijar_precio_item()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    select p.precio_cop into strict new.precio_unitario_cop
    from public.productos p where p.sku = new.sku and p.activo;
  else
    new.precio_unitario_cop := old.precio_unitario_cop;
  end if;
  return new;
end
$$;
create trigger items_fijar_precio
  before insert or update on public.solicitud_items
  for each row execute function app.fijar_precio_item();

create function app.recalcular_totales(p_solicitud uuid)
returns void
language plpgsql set search_path = ''
as $$
declare
  v_subtotal bigint;
  v_porcentaje numeric;
  v_descuento bigint;
begin
  select coalesce(sum(i.cantidad::bigint * i.precio_unitario_cop), 0)
    into v_subtotal
  from public.solicitud_items i where i.solicitud_id = p_solicitud;

  select d.porcentaje into v_porcentaje
  from public.descuentos d
  where d.solicitud_id = p_solicitud and d.estado = 'aprobado';

  v_descuento := round(v_subtotal * coalesce(v_porcentaje, 0) / 100);

  update public.solicitudes
     set subtotal_cop = v_subtotal,
         descuento_cop = v_descuento,
         total_cop = v_subtotal - v_descuento
   where id = p_solicitud;
end
$$;

-- Solo la coordinadora puede dejar un descuento aprobado o rechazado.
create function app.proteger_descuento()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    if new.estado <> 'solicitado' then
      raise exception 'no_autorizado' using errcode = '42501';
    end if;
  elsif new.estado is distinct from old.estado
     and app.rol_actual() is distinct from 'coordinadora' then
    raise exception 'no_autorizado' using errcode = '42501';
  end if;
  return new;
end
$$;
create trigger descuentos_proteger
  before insert or update on public.descuentos
  for each row execute function app.proteger_descuento();

-- Sella autor y fecha, y evita saldos negativos incluso con peticiones simultáneas.
create function app.validar_movimiento()
returns trigger
language plpgsql set search_path = ''
as $$
declare
  v_saldo bigint;
begin
  new.creado_at := now();
  new.usuario_id := (select auth.uid());

  perform pg_advisory_xact_lock(hashtext('stock:' || new.sku));
  select coalesce(sum(m.cantidad), 0) into v_saldo
  from public.movimientos_stock m where m.sku = new.sku;

  if v_saldo + new.cantidad < 0 then
    raise exception 'stock_insuficiente' using errcode = 'P0001';
  end if;
  return new;
end
$$;
create trigger movimientos_validar
  before insert on public.movimientos_stock
  for each row execute function app.validar_movimiento();

create function app.bloquear_mutacion()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  raise exception 'tabla_append_only' using errcode = '42501';
end
$$;

create trigger audit_sin_cambios before update or delete on public.audit_log
  for each row execute function app.bloquear_mutacion();
create trigger audit_sin_truncate before truncate on public.audit_log
  for each statement execute function app.bloquear_mutacion();

create trigger movimientos_sin_cambios before update or delete on public.movimientos_stock
  for each row execute function app.bloquear_mutacion();
create trigger movimientos_sin_truncate before truncate on public.movimientos_stock
  for each statement execute function app.bloquear_mutacion();

create trigger consentimientos_sin_cambios before update or delete on public.consentimientos
  for each row execute function app.bloquear_mutacion();
create trigger consentimientos_sin_truncate before truncate on public.consentimientos
  for each statement execute function app.bloquear_mutacion();

-- Auditoría. Los datos personales entran enmascarados.
create function app.auditar()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_anterior jsonb;
  v_nuevo jsonb;
begin
  if tg_op <> 'INSERT' then v_anterior := to_jsonb(old); end if;
  if tg_op <> 'DELETE' then v_nuevo := to_jsonb(new); end if;

  if tg_table_name = 'solicitud_contacto' then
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

create trigger auditar after insert or update or delete on public.user_roles
  for each row execute function app.auditar('user_id');
create trigger auditar after insert or update or delete on public.campanas
  for each row execute function app.auditar('campana_id');
create trigger auditar after insert or update or delete on public.productos
  for each row execute function app.auditar('sku');
create trigger auditar after insert or update or delete on public.producto_privado
  for each row execute function app.auditar('sku');
create trigger auditar after insert or update or delete on public.compatibilidades
  for each row execute function app.auditar('id');
create trigger auditar after insert or update or delete on public.solicitudes
  for each row execute function app.auditar('id');
create trigger auditar after insert or update or delete on public.solicitud_contacto
  for each row execute function app.auditar('solicitud_id');
create trigger auditar after insert or update or delete on public.solicitud_items
  for each row execute function app.auditar('id');
create trigger auditar after insert or update or delete on public.consentimientos
  for each row execute function app.auditar('id');
create trigger auditar after insert or update or delete on public.descuentos
  for each row execute function app.auditar('id');
create trigger auditar after insert or update or delete on public.movimientos_stock
  for each row execute function app.auditar('id');

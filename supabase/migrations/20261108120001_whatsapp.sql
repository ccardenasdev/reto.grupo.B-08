-- 11 · Contacto por WhatsApp desde el panel.
-- Entrega el teléfono completo solo al asesor asignado y al dueño, y deja constancia en la auditoría.

create function public.panel_whatsapp(p_id uuid)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_rol public.rol_app := app.exigir_rol(array['asesor', 'dueno']::public.rol_app[]);
  v_uid uuid := (select auth.uid());
  v_telefono text;
begin
  select c.telefono into v_telefono
  from public.solicitudes s
  join public.solicitud_contacto c on c.solicitud_id = s.id
  where s.id = p_id and (v_rol = 'dueno' or s.asesor_id = v_uid);

  if v_telefono is null then
    raise exception 'no_autorizado' using errcode = '42501';
  end if;

  insert into public.audit_log (tabla, registro_id, accion, actor, actor_rol)
  values ('solicitud_contacto', p_id::text, 'VER_TELEFONO', v_uid, v_rol::text);

  return jsonb_build_object(
    'telefono', v_telefono,
    -- Solo indica si alcanza el stock; no expone unidades.
    'items', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'sku', i.sku,
        'producto', p.nombre,
        'cantidad', i.cantidad,
        'alcanza', (select coalesce(sum(m.cantidad), 0) from public.movimientos_stock m where m.sku = i.sku) >= i.cantidad
      ) order by i.sku), '[]'::jsonb)
      from public.solicitud_items i join public.productos p on p.sku = i.sku
      where i.solicitud_id = p_id
    )
  );
end
$$;

revoke all on function public.panel_whatsapp(uuid) from public, anon;
grant execute on function public.panel_whatsapp(uuid) to authenticated;

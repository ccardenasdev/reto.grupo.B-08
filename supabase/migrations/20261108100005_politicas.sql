-- 05 · Vista pública, políticas por rol y permisos finales.

-- Vista sin security_invoker a propósito: el anónimo no tiene permisos sobre las tablas base.
-- Expone solo columnas seguras; nunca saldo, mínimo, costo, proveedor ni ubicación.
create view public.catalogo_publico as
select
  p.sku, p.nombre, p.categoria, p.precio_cop, p.marca, p.referencia,
  p.especificacion, p.garantia_meses, p.compatibilidad_texto,
  case
    when s.saldo <= 0 then 'Confirmar con asesor'
    when s.saldo <= p.stock_minimo then 'Pocas unidades'
    else 'Disponible'
  end as disponibilidad,
  date '2026-09-30' as fecha_conteo,
  (select bool_and(c.requiere_asesor) from public.compatibilidades c where c.sku = p.sku) as requiere_asesor,
  (
    select coalesce(jsonb_agg(jsonb_build_object(
      'marca', c.marca_vehiculo, 'modelo', c.modelo,
      'anio_desde', c.anio_desde, 'anio_hasta', c.anio_hasta,
      'motor', c.motor, 'condicion', c.condicion, 'requiere_asesor', c.requiere_asesor
    ) order by c.id), '[]'::jsonb)
    from public.compatibilidades c where c.sku = p.sku
  ) as compatibilidades
from public.productos p
cross join lateral (
  select coalesce(sum(m.cantidad), 0) as saldo
  from public.movimientos_stock m where m.sku = p.sku
) s
where p.activo;

-- Políticas de lectura. Toda escritura pasa por funciones del servidor.
create policy "propio rol" on public.user_roles
  for select to authenticated using (user_id = (select auth.uid()));

create policy "personal lee campañas" on public.campanas
  for select to authenticated using (app.rol_actual() is not null);

create policy "personal lee productos" on public.productos
  for select to authenticated using (app.rol_actual() is not null);

create policy "personal lee compatibilidades" on public.compatibilidades
  for select to authenticated using (app.rol_actual() is not null);

create policy "coordinadora lee privado" on public.producto_privado
  for select to authenticated using (app.rol_actual() = 'coordinadora');

create policy "asesor: propias o sin asignar" on public.solicitudes
  for select to authenticated
  using (app.rol_actual() = 'asesor' and (asesor_id is null or asesor_id = (select auth.uid())));

create policy "coordinadora lee solicitudes" on public.solicitudes
  for select to authenticated using (app.rol_actual() = 'coordinadora');

create policy "asesor: ítems propios o sin asignar" on public.solicitud_items
  for select to authenticated
  using (
    app.rol_actual() = 'asesor'
    and exists (
      select 1 from public.solicitudes s
      where s.id = solicitud_id and (s.asesor_id is null or s.asesor_id = (select auth.uid()))
    )
  );

create policy "coordinadora y bodega leen ítems" on public.solicitud_items
  for select to authenticated using (app.rol_actual() in ('coordinadora', 'bodega'));

create policy "coordinadora lee consentimientos" on public.consentimientos
  for select to authenticated using (app.rol_actual() = 'coordinadora');

create policy "asesor: descuentos de sus solicitudes" on public.descuentos
  for select to authenticated
  using (
    app.rol_actual() = 'asesor'
    and exists (select 1 from public.solicitudes s where s.id = solicitud_id and s.asesor_id = (select auth.uid()))
  );

create policy "coordinadora lee descuentos" on public.descuentos
  for select to authenticated using (app.rol_actual() = 'coordinadora');

create policy "bodega y coordinadora leen movimientos" on public.movimientos_stock
  for select to authenticated using (app.rol_actual() in ('bodega', 'coordinadora'));

create policy "coordinadora lee auditoría" on public.audit_log
  for select to authenticated using (app.rol_actual() = 'coordinadora');

-- solicitud_contacto, limites_peticiones e intentos_seguimiento no tienen política:
-- los teléfonos solo salen por funciones que los enmascaran según el rol.

revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
revoke all on all functions in schema public from public, anon, authenticated;
revoke all on all functions in schema app from public, anon, authenticated;

grant usage on schema public to anon, authenticated, service_role;
grant select on public.catalogo_publico to anon, authenticated;

grant select on
  public.user_roles, public.campanas, public.productos, public.compatibilidades,
  public.producto_privado, public.solicitudes, public.solicitud_items,
  public.consentimientos, public.descuentos, public.movimientos_stock, public.audit_log
to authenticated;

grant execute on function app.rol_actual() to authenticated, service_role;

-- Explícito para no depender de los permisos por defecto de la plataforma.
grant select, insert, update, delete on all tables in schema public to service_role;

grant execute on function
  public.panel_bandeja(),
  public.panel_detalle(uuid),
  public.panel_tomar(uuid),
  public.panel_asesores(),
  public.panel_asignar(uuid, uuid),
  public.panel_cambiar_estado(uuid, public.estado_solicitud, text),
  public.panel_registrar_solicitud(jsonb, public.canal_solicitud),
  public.descuento_solicitar(uuid, numeric, text),
  public.descuento_resolver(uuid, boolean),
  public.descuentos_pendientes(),
  public.bodega_cola(),
  public.bodega_confirmar_item(uuid, boolean),
  public.bodega_stock(),
  public.bodega_registrar_movimiento(text, integer, public.tipo_movimiento, text),
  public.gerencia_indicadores()
to authenticated;

grant execute on function
  public.crear_solicitud_publica(jsonb),
  public.consumir_limite(text, integer, integer),
  public.consultar_seguimiento(text, text, text)
to service_role;

-- Ni siquiera service_role puede alterar los registros append-only.
revoke insert, update, delete, truncate on public.audit_log from service_role;
revoke update, delete, truncate on public.movimientos_stock from service_role;
revoke update, delete, truncate on public.consentimientos from service_role;

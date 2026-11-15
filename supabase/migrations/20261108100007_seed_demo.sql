-- 07 · Solicitudes de demostración, claramente ficticias.
-- Nombres con prefijo [DEMO] y teléfonos 3000000xxx que no pertenecen a clientes del caso.
-- El sellado se omite solo aquí, para simular antigüedad y poder ver la alerta de 4 h.

alter table public.solicitudes disable trigger solicitudes_sellar;

with nuevas (codigo, estado, canal, tipo, vehiculo, campana, recibida, primera, precio, nombre, telefono, sku, cantidad) as (
  values
    ('DEMO00000001', 'recibida', 'web', 'particular', 'Chevrolet Sail 2016', 'CMP-02', now() - interval '6 hours', null::timestamptz, null::timestamptz, '[DEMO] Cliente Ficticio Uno', '3000000001', 'FI-602', 1),
    ('DEMO00000002', 'recibida', 'web', 'taller', 'Renault Logan 2017', null, now() - interval '40 minutes', null, null, '[DEMO] Taller Ficticio Dos', '3000000002', 'FR-102', 2),
    ('DEMO00000003', 'en_revision', 'whatsapp', 'taller', 'Mazda 3 2018', 'CMP-03', now() - interval '3 hours', now() - interval '150 minutes', null, '[DEMO] Taller Ficticio Tres', '3000000003', 'FR-101', 4),
    ('DEMO00000004', 'precio_enviado', 'telefono', 'particular', 'Chevrolet Beat 2019', null, now() - interval '1 day', now() - interval '23 hours', now() - interval '22 hours', '[DEMO] Cliente Ficticio Cuatro', '3000000004', 'SU-302', 2)
), ins as (
  insert into public.solicitudes (codigo, estado, canal, tipo_cliente, vehiculo, campana_origen, recibida_at, primera_respuesta_at, precio_enviado_at, es_demo)
  select n.codigo, n.estado::public.estado_solicitud, n.canal::public.canal_solicitud, n.tipo::public.tipo_cliente, n.vehiculo, n.campana, n.recibida, n.primera, n.precio, true
  from nuevas n
  returning id, codigo
), contacto as (
  insert into public.solicitud_contacto (solicitud_id, nombre, telefono)
  select i.id, n.nombre, n.telefono from ins i join nuevas n using (codigo)
), items as (
  insert into public.solicitud_items (solicitud_id, sku, cantidad, precio_unitario_cop)
  select i.id, n.sku, n.cantidad, 1 from ins i join nuevas n using (codigo)
)
insert into public.consentimientos (solicitud_id, tipo, otorgado, version_aviso)
select i.id, 'tratamiento_datos'::public.tipo_consentimiento, true, 'v1-2026-11' from ins i;

alter table public.solicitudes enable trigger solicitudes_sellar;

select app.recalcular_totales(s.id) from public.solicitudes s where s.es_demo;

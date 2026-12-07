-- Frente de negocio: datos de las pestañas "Cartera RFM" e "Indicadores" (tablero de 9 KPIs).
-- Solo gerencia y el dueño (app.exigir_rol(['gerencia']) también deja pasar al dueño, con MFA).
-- Las solicitudes van resumidas: sin código, contacto, vehículo ni asesor; solo lo que usan los indicadores.

create or replace function public.negocio_tablero()
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform app.exigir_rol(array['gerencia']::public.rol_app[]);
  return jsonb_build_object(
    'rfm', (
      select coalesce(jsonb_agg(to_jsonb(r)
        order by (r.r_score + r.f_score + r.m_score) desc, r.monto_total_cop desc, r.cliente_codigo), '[]'::jsonb)
      from public.rfm_cartera r
    ),
    'solicitudes', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'estado', s.estado,
        'canal', s.canal,
        'tipo_cliente', s.tipo_cliente,
        'con_campana', s.campana_origen is not null,
        'recibida_at', s.recibida_at,
        'precio_enviado_at', s.precio_enviado_at,
        'alerta_make_at', s.alerta_make_at,
        'mensajes_enviados', s.mensajes_enviados,
        'skus', (select count(*) from public.solicitud_items i where i.solicitud_id = s.id)
      ) order by s.recibida_at), '[]'::jsonb)
      from public.solicitudes s
    ),
    'avisos_sla_total', (
      select count(*) from public.make_eventos e where e.evento = 'seguimiento_sla_vencido'
    )
  );
end
$$;
revoke all on function public.negocio_tablero() from public, anon;
grant execute on function public.negocio_tablero() to authenticated;

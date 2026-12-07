-- 12 · Pasarela de pagos Carsystem Pay.
-- El pago en línea ya no lo decide esta base: lo procesa la pasarela externa (servidor a servidor desde la
-- Edge Function) y aquí solo se registra el resultado que ella devuelve. El valor sale siempre de la base.

alter table public.solicitudes
  add column pago_idempotency_key uuid,
  add column pago_id_transaccion uuid,
  add column pago_codigo_respuesta text check (char_length(pago_codigo_respuesta) <= 40),
  add column pago_actualizado_at timestamptz;
create unique index solicitudes_pago_idem_idx on public.solicitudes (pago_idempotency_key) where pago_idempotency_key is not null;

-- Devuelve lo necesario para cobrar un pedido pendiente. La clave de idempotencia se crea una sola vez
-- y se reutiliza en cada reintento, para que la pasarela nunca cobre dos veces el mismo pedido.
create function public.pasarela_preparar_pago(p_codigo text)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_id uuid;
  v_clave uuid;
begin
  update public.solicitudes
     set pago_idempotency_key = coalesce(pago_idempotency_key, gen_random_uuid())
   where codigo = upper(left(coalesce(p_codigo, ''), 32))
     and metodo_pago = 'pago_simulado'
     and estado_pago = 'pendiente'
     and total_cop > 0
  returning id, pago_idempotency_key into v_id, v_clave;
  if v_id is null then
    return null;
  end if;

  return (
    select jsonb_build_object(
      'codigo', s.codigo,
      'total_cop', s.total_cop,
      'idempotency_key', v_clave,
      'nombre', c.nombre,
      'telefono', c.telefono,
      'correo', u.email
    )
    from public.solicitudes s
    join public.solicitud_contacto c on c.solicitud_id = s.id
    left join auth.users u on u.id = s.cliente_id
    where s.id = v_id
  );
end
$$;

-- Registra lo que respondió la pasarela. Solo APROBADO y RECHAZADO cierran el pago; cualquier otro
-- estado (PENDIENTE, EN_PROCESO) deja el pedido pendiente pero guarda la transacción para conciliar.
create function public.pasarela_registrar_pago(
  p_codigo text, p_estado text, p_id_transaccion uuid, p_codigo_respuesta text
)
returns boolean
language plpgsql security definer set search_path = ''
as $$
begin
  update public.solicitudes
     set estado_pago = case p_estado
                         when 'APROBADO' then 'aprobado_simulado'
                         when 'RECHAZADO' then 'rechazado_simulado'
                         when 'CANCELADO' then 'rechazado_simulado'
                         else estado_pago
                       end,
         pago_id_transaccion = coalesce(p_id_transaccion, pago_id_transaccion),
         pago_codigo_respuesta = left(p_codigo_respuesta, 40),
         pago_actualizado_at = now()
   where codigo = upper(left(coalesce(p_codigo, ''), 32))
     and metodo_pago = 'pago_simulado'
     and estado_pago = 'pendiente';
  return found;
end
$$;

-- El panel ve el número de transacción de la pasarela.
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

-- Ya nadie aprueba un pago sin pasar por la pasarela.
revoke execute on function public.simular_pago(text, boolean) from service_role;

revoke all on function public.pasarela_preparar_pago(text) from public, anon, authenticated;
revoke all on function public.pasarela_registrar_pago(text, text, uuid, text) from public, anon, authenticated;
grant execute on function
  public.pasarela_preparar_pago(text),
  public.pasarela_registrar_pago(text, text, uuid, text)
  to service_role;

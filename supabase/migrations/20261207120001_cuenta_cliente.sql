-- Mi cuenta: el cliente ve y corrige sus datos, y puede activar la verificación en dos pasos (TOTP).
-- Si la activó, sus datos y pedidos solo se leen o cambian con una sesión verificada (aal2):
-- con la contraseña sola ya no basta.

-- Verdadero si la sesión puede ver los datos del cliente: sin MFA activo basta la contraseña;
-- con MFA activo hace falta aal2. auth.mfa_factors la mantiene Supabase Auth.
create function app.cliente_sesion_valida()
returns boolean
language sql stable security definer set search_path = ''
as $$
  select coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2'
      or not exists (
        select 1 from auth.mfa_factors f
        where f.user_id = (select auth.uid()) and f.status = 'verified'
      )
$$;

revoke all on function app.cliente_sesion_valida() from public, anon;
grant execute on function app.cliente_sesion_valida() to authenticated, service_role;

-- La lectura directa de la tabla también exige el segundo paso a quien lo activó.
create policy "cliente con mfa exige aal2" on public.clientes
  as restrictive for select to authenticated
  using ((select app.cliente_sesion_valida()));

create or replace function public.cliente_perfil()
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if v_uid is null then
    return null;
  end if;
  if not app.cliente_sesion_valida() then
    raise exception 'mfa_requerido' using errcode = '42501';
  end if;
  return (
    select jsonb_build_object(
      'nombre', c.nombre, 'telefono', c.telefono, 'tipo', c.tipo, 'bienvenida_usada', c.bienvenida_usada,
      'autoriza_marketing', c.autoriza_marketing, 'autoriza_datos_at', c.autoriza_datos_at,
      'version_aviso', c.version_aviso, 'creado_at', c.creado_at
    )
    from public.clientes c where c.user_id = v_uid
  );
end
$$;

create or replace function public.cliente_mis_pedidos()
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if v_uid is null or not exists (select 1 from public.clientes c where c.user_id = v_uid) then
    raise exception 'no_autorizado' using errcode = '42501';
  end if;
  if not app.cliente_sesion_valida() then
    raise exception 'mfa_requerido' using errcode = '42501';
  end if;
  return (
    select coalesce(jsonb_agg(jsonb_build_object(
      'codigo', s.codigo, 'estado', s.estado, 'recibida_at', s.recibida_at,
      'subtotal_cop', s.subtotal_cop, 'descuento_cop', s.descuento_cop, 'total_cop', s.total_cop,
      'metodo_pago', s.metodo_pago, 'estado_pago', s.estado_pago, 'pago_metodo', s.pago_metodo,
      'descuento_auto_tipo', s.descuento_auto_tipo,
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

-- Corrige nombre, teléfono, tipo de cliente y la autorización de promociones. Solo cambian
-- los campos que llegan; el correo se cambia por Supabase Auth, con confirmación por correo.
create function public.cliente_actualizar_perfil(p jsonb)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_c public.clientes;
  v_nombre text;
  v_telefono text;
  v_tipo text;
  v_marketing boolean;
begin
  if v_uid is null then
    raise exception 'no_autorizado' using errcode = '42501';
  end if;
  select * into v_c from public.clientes c where c.user_id = v_uid for update;
  if not found then
    raise exception 'no_autorizado' using errcode = '42501';
  end if;
  if not app.cliente_sesion_valida() then
    raise exception 'mfa_requerido' using errcode = '42501';
  end if;
  if jsonb_typeof(p) is distinct from 'object'
     or exists (select 1 from jsonb_object_keys(p) k where k not in ('nombre', 'telefono', 'tipo', 'autoriza_marketing')) then
    raise exception 'datos_invalidos' using errcode = 'P0001';
  end if;

  v_nombre := case when p ? 'nombre' then btrim(coalesce(p ->> 'nombre', '')) else v_c.nombre end;
  v_telefono := case when p ? 'telefono'
    then regexp_replace(coalesce(p ->> 'telefono', ''), '[[:space:]()-]', '', 'g') else v_c.telefono end;
  v_tipo := case when p ? 'tipo' then p ->> 'tipo' else v_c.tipo::text end;
  if p ? 'autoriza_marketing' then
    if jsonb_typeof(p -> 'autoriza_marketing') is distinct from 'boolean' then
      raise exception 'datos_invalidos' using errcode = 'P0001';
    end if;
    v_marketing := (p ->> 'autoriza_marketing')::boolean;
  else
    v_marketing := v_c.autoriza_marketing;
  end if;

  if char_length(v_nombre) not between 2 and 100
     or v_telefono !~ '^\+?[0-9]{7,15}$'
     or v_tipo is null or v_tipo not in ('taller', 'particular') then
    raise exception 'datos_invalidos' using errcode = 'P0001';
  end if;

  update public.clientes
     set nombre = v_nombre, telefono = v_telefono, tipo = v_tipo::public.tipo_cliente,
         autoriza_marketing = v_marketing
   where user_id = v_uid;
  return public.cliente_perfil();
end
$$;

revoke all on function public.cliente_actualizar_perfil(jsonb) from public, anon;
grant execute on function public.cliente_actualizar_perfil(jsonb) to authenticated;

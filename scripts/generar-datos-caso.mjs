// Genera la migración con los archivos del caso para el panel del dueño.
// Uso: node scripts/generar-datos-caso.mjs <carpeta-con-los-csv>
// clientes.csv e interacciones.csv quedan fuera por regla del proyecto, y se elimina cliente_id del resto.
import fs from 'node:fs'
import path from 'node:path'

const carpeta = process.argv[2]
const DATASETS = ['productos', 'inventario', 'cotizaciones', 'ventas', 'campanas', 'publicaciones', 'pqr']
const COLUMNAS_EXCLUIDAS = new Set(['cliente_id'])
const SALIDA = 'supabase/migrations/20261108110003_datos_caso.sql'

function leerCsv(nombre) {
  const t = fs.readFileSync(path.join(carpeta, `${nombre}.csv`), 'utf8').replace(/^﻿/, '')
  const filas = []
  let fila = []
  let celda = ''
  let comillas = false
  for (let i = 0; i < t.length; i++) {
    const c = t[i]
    if (comillas) {
      if (c === '"' && t[i + 1] === '"') { celda += '"'; i++ }
      else if (c === '"') comillas = false
      else celda += c
    } else if (c === '"') comillas = true
    else if (c === ',') { fila.push(celda); celda = '' }
    else if (c === '\n') { fila.push(celda.replace(/\r$/, '')); filas.push(fila); fila = []; celda = '' }
    else celda += c
  }
  if (celda || fila.length) { fila.push(celda); filas.push(fila) }
  const encabezado = filas.shift()
  return filas.map((f) => {
    const o = {}
    encabezado.forEach((k, i) => {
      if (COLUMNAS_EXCLUIDAS.has(k)) return
      const v = f[i] ?? ''
      o[k] = v !== '' && /^-?\d+(\.\d+)?$/.test(v) && !/^0\d/.test(v) ? Number(v) : v
    })
    return o
  })
}

const partes = DATASETS.map((d) => {
  const filas = leerCsv(d)
  console.log(`${d}: ${filas.length} filas`)
  return `insert into public.caso_datos (dataset, fila, datos)\nselect '${d}', e.ord, e.valor\nfrom jsonb_array_elements($dato$${JSON.stringify(filas)}$dato$::jsonb) with ordinality as e (valor, ord);`
})

const sql = `-- 10 · Archivos del caso para el panel del dueño. Generado por scripts/generar-datos-caso.mjs.
-- No incluye clientes.csv ni interacciones.csv, y se elimina cliente_id de los demás.

create table public.caso_datos (
  dataset text not null check (dataset in (${DATASETS.map((d) => `'${d}'`).join(', ')})),
  fila integer not null,
  datos jsonb not null,
  primary key (dataset, fila)
);
alter table public.caso_datos enable row level security;

create policy "dueño lee datos del caso" on public.caso_datos
  for select to authenticated using (app.rol_actual() = 'dueno');

revoke all on public.caso_datos from anon, authenticated;
grant select on public.caso_datos to authenticated;
grant select on public.caso_datos to service_role;

${partes.join('\n\n')}

create function public.dueno_datos()
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform app.exigir_rol(array['dueno']::public.rol_app[]);
  return (
    select coalesce(jsonb_object_agg(g.dataset, g.filas), '{}'::jsonb)
    from (
      select c.dataset, jsonb_agg(c.datos order by c.fila) as filas
      from public.caso_datos c group by c.dataset
    ) g
  );
end
$$;

-- Compras de la tienda con inicio y fin. Sin nombre ni teléfono del cliente.
create function public.dueno_compras()
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform app.exigir_rol(array['dueno']::public.rol_app[]);
  return (
    select coalesce(jsonb_agg(jsonb_build_object(
      'codigo', s.codigo, 'estado', s.estado, 'canal', s.canal, 'tipo_cliente', s.tipo_cliente,
      'cuenta_registrada', s.cliente_id is not null, 'metodo_pago', s.metodo_pago, 'estado_pago', s.estado_pago,
      'precio_modo', s.precio_modo, 'descuento_automatico', s.descuento_auto_tipo,
      'subtotal_cop', s.subtotal_cop, 'descuento_cop', s.descuento_cop, 'total_cop', s.total_cop,
      'empezo', s.recibida_at, 'precio_enviado', s.precio_enviado_at,
      'productos', (
        select string_agg(p.nombre || ' x' || i.cantidad, ', ' order by p.nombre)
        from public.solicitud_items i join public.productos p on p.sku = i.sku
        where i.solicitud_id = s.id
      ),
      'unidades', (select coalesce(sum(i.cantidad), 0) from public.solicitud_items i where i.solicitud_id = s.id),
      'termino', (
        select max(a.fecha) from public.audit_log a
        where s.estado in ('entregada', 'perdida') and a.tabla = 'solicitudes'
          and a.registro_id = s.id::text and a.accion = 'UPDATE'
          and a.valor_nuevo ->> 'estado' = s.estado::text
          and a.valor_anterior ->> 'estado' is distinct from s.estado::text
      )
    ) order by s.recibida_at desc), '[]'::jsonb)
    from public.solicitudes s
  );
end
$$;

revoke all on function public.dueno_datos(), public.dueno_compras() from public, anon;
grant execute on function public.dueno_datos(), public.dueno_compras() to authenticated;
`

fs.writeFileSync(SALIDA, sql)
console.log(`Escrito ${SALIDA}`)

import type { PGlite } from '@electric-sql/pglite'
import { beforeAll, describe, expect, it } from 'vitest'
import { manejarCrearSolicitud } from '../../supabase/functions/_shared/crear-solicitud'
import type { Dependencias, Rpc } from '../../supabase/functions/_shared/http'
import { manejarPago } from '../../supabase/functions/_shared/pagar'
import {
  anon, asesorA, bodega, como, coordinadora, crearBase, crearSolicitud, dueno, gerencia,
  servicio, solicitudBase, USUARIOS, type Actor,
} from './harness'

let db: PGlite
let secuencia = 0

const FIRMAS: Record<string, string> = {
  consumir_limite: 'select public.consumir_limite($1, $2, $3) as r',
  crear_solicitud_publica: 'select public.crear_solicitud_publica($1::jsonb, $2::uuid) as r',
  pasarela_pagar_pedido: 'select public.pasarela_pagar_pedido($1, $2, $3) as r',
}

const rpc: Rpc = async (nombre, args) => {
  const valores = Object.values(args).map((v) => (typeof v === 'object' && v !== null ? JSON.stringify(v) : v))
  const r = await como<{ r: unknown }>(db, servicio, FIRMAS[nombre], valores)
  return r.error ? { data: null, error: { message: r.error } } : { data: r.rows[0].r, error: null }
}
// El token de prueba es el id del usuario; un token "falso" no autentica a nadie.
const deps: Dependencias = {
  rpc, salt: 'sal', origenes: [],
  obtenerUsuario: async (t) => (t.startsWith('falso') ? null : t),
  esperaMs: 0,
}

const peticion = (cuerpo: unknown, token?: string) =>
  new Request('http://local/fn', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'cf-connecting-ip': `203.0.${(secuencia >> 8) & 255}.${secuencia++ & 255}`,
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(cuerpo),
  })

async function crearCliente() {
  const n = (++secuencia).toString(16).padStart(12, '0')
  const uid = `10000000-0000-4000-8000-${n}`
  await db.query('insert into auth.users (id) values ($1)', [uid])
  const actor: Actor = { rol: 'authenticated', uid, aal: 'aal1' }
  const r = await como(db, actor, 'select public.cliente_registrar($1::jsonb)', [
    JSON.stringify({ nombre: '[TEST] Registrado', telefono: '3000002020', tipo: 'taller', autoriza_datos: true, version_aviso: 'v1-2026-11' }),
  ])
  expect(r.error).toBeNull()
  return { uid, actor }
}

type Compra = { codigo: string; total_cop: number; descuento_tipo: string | null; descuento_pct: number }

const comprar = async (extra: Record<string, unknown>, token?: string) => {
  const res = await manejarCrearSolicitud(peticion({ ...solicitudBase(extra), sitio_web: '' }, token), deps)
  expect(res.status).toBe(200)
  return (await res.json()) as Compra
}

const pedido25 = { items: [{ sku: 'FI-602', cantidad: 25 }] }
const pedido24 = { items: [{ sku: 'FI-602', cantidad: 24 }] }
const PRECIO = 67000

beforeAll(async () => {
  db = await crearBase()
})

describe('Precio mayorista: 20 % con más de 24 unidades para registrados', () => {
  it('un visitante sin cuenta no lo obtiene aunque active el botón', async () => {
    const c = await comprar({ ...pedido25, modo_mayorista: true })
    expect(c.total_cop).toBe(25 * PRECIO)
    expect(c.descuento_tipo).toBeNull()
  })

  it('un token falso tampoco', async () => {
    const c = await comprar({ ...pedido25, modo_mayorista: true }, 'falso-token')
    expect(c.total_cop).toBe(25 * PRECIO)
  })

  it('un cliente_id en el cuerpo no suplanta a nadie', async () => {
    const { uid } = await crearCliente()
    const c = await comprar({ ...pedido25, modo_mayorista: true, cliente_id: uid, p_cliente: uid })
    expect(c.descuento_tipo).toBeNull()
  })

  it('un registrado con 25 unidades paga 20 % menos', async () => {
    const { uid } = await crearCliente()
    const c = await comprar({ ...pedido25, modo_mayorista: true }, uid)
    expect(c.descuento_tipo).toBe('mayorista')
    expect(c.total_cop).toBe(25 * PRECIO * 0.8)
  })

  it('con 24 unidades no aplica', async () => {
    const { uid } = await crearCliente()
    const c = await comprar({ ...pedido24, modo_mayorista: true }, uid)
    expect(c.descuento_tipo).toBe('bienvenida')
  })

  it('sin activar el botón no aplica', async () => {
    const { uid } = await crearCliente()
    const c = await comprar(pedido25, uid)
    expect(c.descuento_tipo).toBe('bienvenida')
  })

  it('se suma por todas las unidades del pedido', async () => {
    const { uid } = await crearCliente()
    const c = await comprar({ modo_mayorista: true, items: [{ sku: 'FI-602', cantidad: 13 }, { sku: 'FI-601', cantidad: 12 }] }, uid)
    expect(c.descuento_tipo).toBe('mayorista')
  })
})

describe('Bono de bienvenida: 5 % en la primera compra', () => {
  it('aplica una sola vez', async () => {
    const { uid } = await crearCliente()
    const primera = await comprar({}, uid)
    expect(primera.descuento_tipo).toBe('bienvenida')
    expect(primera.total_cop).toBe(Math.round(2 * PRECIO * 0.95))
    const segunda = await comprar({}, uid)
    expect(segunda.descuento_tipo).toBeNull()
    expect(segunda.total_cop).toBe(2 * PRECIO)
  })

  it('no se acumula con mayorista y queda disponible', async () => {
    const { uid } = await crearCliente()
    expect((await comprar({ ...pedido25, modo_mayorista: true }, uid)).descuento_pct).toBe(20)
    expect((await comprar({}, uid)).descuento_tipo).toBe('bienvenida')
  })

  it('el cliente no puede reiniciar su bono', async () => {
    const { uid, actor } = await crearCliente()
    const r = await como(db, actor, 'update public.clientes set bienvenida_usada = false where user_id = $1', [uid])
    expect(r.error).toMatch(/permission denied/)
  })

  it('el registro exige autorización de datos', async () => {
    const uid = '10000000-0000-4000-8000-ffffffffffff'
    await db.query('insert into auth.users (id) values ($1)', [uid])
    const r = await como(db, { rol: 'authenticated', uid, aal: 'aal1' }, 'select public.cliente_registrar($1::jsonb)', [
      JSON.stringify({ nombre: 'Sin Permiso', telefono: '3000002021', tipo: 'taller', autoriza_datos: false, version_aviso: 'v1-2026-11' }),
    ])
    expect(r.error).toMatch(/datos_invalidos/)
  })
})

describe('Cuentas de clientes', () => {
  it('un cliente registrado no tiene acceso interno', async () => {
    const { actor } = await crearCliente()
    expect((await como(db, actor, 'select public.panel_bandeja()')).error).toMatch(/no_autorizado/)
    expect((await como(db, actor, 'select public.dueno_productos()')).error).toMatch(/no_autorizado/)
    expect((await como(db, actor, 'select public.dueno_datos()')).error).toMatch(/no_autorizado/)
    expect((await como(db, actor, 'select * from public.solicitudes')).rows).toHaveLength(0)
    expect((await como(db, actor, 'select * from public.productos')).rows).toHaveLength(0)
  })

  it('aunque tenga aal2 sigue sin rol interno', async () => {
    const { uid } = await crearCliente()
    const r = await como(db, { rol: 'authenticated', uid, aal: 'aal2' }, 'select public.panel_bandeja()')
    expect(r.error).toMatch(/no_autorizado/)
  })

  it('solo ve sus propios pedidos', async () => {
    const a = await crearCliente()
    const b = await crearCliente()
    const compra = await comprar({}, a.uid)
    const ver = async (act: Actor) =>
      JSON.stringify((await como<{ r: unknown }>(db, act, 'select public.cliente_mis_pedidos() as r')).rows[0].r)
    expect(await ver(a.actor)).toContain(compra.codigo)
    expect(await ver(b.actor)).not.toContain(compra.codigo)
    expect((await como(db, b.actor, 'select * from public.clientes where user_id = $1', [a.uid])).rows).toHaveLength(0)
  })

  it('el personal interno no puede crearse perfil de cliente', async () => {
    expect((await como(db, asesorA, `select public.cliente_registrar('{}'::jsonb)`)).error).toMatch(/no_autorizado/)
  })

  it('la auditoría enmascara los datos del cliente', async () => {
    await crearCliente()
    const r = await como(db, coordinadora, `select valor_nuevo from public.audit_log where tabla = 'clientes'`)
    expect(JSON.stringify(r.rows)).not.toContain('3000002020')
    expect(JSON.stringify(r.rows)).toContain('***-***-2020')
  })
})

describe('Pago', () => {
  const pagar = (codigo: unknown, simulacion: unknown, extra: Record<string, unknown> = {}, d: Dependencias = deps) =>
    manejarPago(peticion({ codigo, simulacion, ...extra }), d)
  const pago = async (codigo: string) =>
    (await como<{ e: string }>(db, servicio, 'select estado_pago as e from public.solicitudes where codigo = $1', [codigo])).rows[0].e
  const fila = async (codigo: string) =>
    (await como<{ total_cop: string; pago_id_transaccion: string | null; pago_idempotency_key: string | null }>(
      db, servicio, 'select total_cop, pago_id_transaccion, pago_idempotency_key from public.solicitudes where codigo = $1', [codigo],
    )).rows[0]
  const cobros = async (codigo: string) =>
    (await como<{ estado_pago: string; valor: string; metodo_pago: string; nombre: string; correo: string; intentos: number; historial: string[] }>(
      db, servicio,
      `select p.estado_pago, p.valor, p.metodo_pago, c.nombre, c.correo, i.intentos,
              (select array_agg(h.estado_nuevo order by h.id_evento) from public.pasarela_historial h where h.id_transaccion = t.id_transaccion) as historial
         from public.pasarela_pagos p
         join public.pasarela_clientes c on c.id_cliente = p.id_cliente
         join public.pasarela_transacciones t on t.id_pago = p.id_pago
         left join public.pasarela_idempotencia i on i.id_transaccion = t.id_transaccion
        where p.referencia_pago = $1`, [codigo],
    )).rows

  it('exige método de pago', async () => {
    const res = await manejarCrearSolicitud(peticion({ ...solicitudBase({ metodo_pago: undefined }), sitio_web: '' }), deps)
    expect(res.status).toBe(400)
    const res2 = await manejarCrearSolicitud(peticion({ ...solicitudBase({ metodo_pago: 'tarjeta' }), sitio_web: '' }), deps)
    expect(res2.status).toBe(400)
  })

  it('contra entrega queda para cobrar al entregar y no pasa por la pasarela', async () => {
    const c = await comprar({ metodo_pago: 'contra_entrega' })
    expect(await pago(c.codigo)).toBe('al_entregar')
    expect((await pagar(c.codigo, 'APROBADO')).status).toBe(400)
    expect(await pago(c.codigo)).toBe('al_entregar')
    expect(await cobros(c.codigo)).toHaveLength(0)
  })

  it('la pasarela aprueba el pago una sola vez y el pedido queda enlazado a la transacción', async () => {
    const c = await comprar({ metodo_pago: 'pago_simulado' })
    expect(await pago(c.codigo)).toBe('pendiente')
    const res = await pagar(c.codigo, 'APROBADO')
    expect(res.status).toBe(200)
    const cuerpo = await res.json()
    expect(cuerpo).toMatchObject({ estado: 'APROBADO', codigo_respuesta: 'SIM_00', metodo_pago: 'PSE', referencia: c.codigo, intentos: 1 })
    expect(await pago(c.codigo)).toBe('aprobado_simulado')
    expect((await fila(c.codigo)).pago_id_transaccion).toBe(cuerpo.id_transaccion)
    expect((await pagar(c.codigo, 'RECHAZADO')).status).toBe(400)
    expect(await pago(c.codigo)).toBe('aprobado_simulado')
    const [cobro] = await cobros(c.codigo)
    expect(cobro.estado_pago).toBe('APROBADO')
    expect(cobro.historial).toEqual(['EN_PROCESO', 'APROBADO'])
    expect(await cobros(c.codigo)).toHaveLength(1)
  })

  it('el rechazo lo decide la pasarela', async () => {
    const c = await comprar({ metodo_pago: 'pago_simulado' })
    const res = await pagar(c.codigo, 'RECHAZADO', { metodo_pago: 'TARJETA_DEBITO' })
    expect(res.status).toBe(200)
    expect(await res.json()).toMatchObject({ estado: 'RECHAZADO', codigo_respuesta: 'SIM_51', metodo_pago: 'TARJETA_DEBITO' })
    expect(await pago(c.codigo)).toBe('rechazado_simulado')
  })

  it('el valor y el cliente salen de la base, no del navegador', async () => {
    const c = await comprar({ metodo_pago: 'pago_simulado' })
    await pagar(c.codigo, 'APROBADO', { valor: 1, total_cop: 1, cliente: { nombre: 'Otro', correo: 'x@y.co' } })
    const [cobro] = await cobros(c.codigo)
    expect(Number(cobro.valor)).toBe(Number((await fila(c.codigo)).total_cop))
    expect(cobro.nombre).toBe(solicitudBase().nombre)
    // Pedido sin cuenta: la pasarela exige correo y se usa una dirección que no se entrega.
    expect(cobro.correo).toBe(`pedido-${c.codigo.toLowerCase()}@carsystem.invalid`)
  })

  it('un medio o una simulación desconocidos no cobran', async () => {
    const c = await comprar({ metodo_pago: 'pago_simulado' })
    expect((await pagar(c.codigo, 'APROBADO', { metodo_pago: 'EFECTIVO' })).status).toBe(400)
    expect((await pagar(c.codigo, 'DUPLICADA')).status).toBe(400)
    expect((await pagar(c.codigo, undefined)).status).toBe(400)
    expect(await cobros(c.codigo)).toHaveLength(0)
  })

  it('acepta el formato anterior del navegador (aprobar)', async () => {
    const c = await comprar({ metodo_pago: 'pago_simulado' })
    const res = await manejarPago(peticion({ codigo: c.codigo, aprobar: false }), deps)
    expect((await res.json()).estado).toBe('RECHAZADO')
  })

  it('una falla temporal del banco se reintenta con la misma clave y cobra una sola vez', async () => {
    const c = await comprar({ metodo_pago: 'pago_simulado' })
    const res = await pagar(c.codigo, 'ERROR_TEMPORAL')
    expect(res.status).toBe(200)
    expect(await res.json()).toMatchObject({ estado: 'APROBADO', intentos: 2 })
    const [cobro] = await cobros(c.codigo)
    expect(cobro.intentos).toBe(2)
    expect(cobro.historial).toEqual(['EN_PROCESO', 'ERROR', 'EN_PROCESO', 'APROBADO'])
    const clave = (await fila(c.codigo)).pago_idempotency_key
    const idem = await como<{ n: number }>(db, servicio, 'select count(*)::int as n from public.pasarela_idempotencia where idempotency_key = $1', [clave])
    expect(idem.rows[0].n).toBe(1)
    expect(await pago(c.codigo)).toBe('aprobado_simulado')
  })

  it('si el banco no responde, el pedido sigue pendiente y el reintento repite la petición original', async () => {
    const c = await comprar({ metodo_pago: 'pago_simulado' })
    // Dos intentos sin respuesta del banco (504), como si el navegador se hubiera cerrado a mitad del cobro.
    for (let i = 0; i < 2; i++) {
      const r = await como<{ r: { status: number } }>(db, servicio, `select public.pasarela_pagar_pedido($1, 'PSE', 'TIMEOUT') as r`, [c.codigo])
      expect(r.rows[0].r.status).toBe(504)
    }
    expect(await pago(c.codigo)).toBe('pendiente')
    expect((await fila(c.codigo)).pago_id_transaccion).not.toBeNull()
    expect((await cobros(c.codigo))[0].estado_pago).toBe('ERROR')
    // Ahora pide rechazar, pero el banco ya tiene la petición original: se repite tal cual y se resuelve.
    const res = await pagar(c.codigo, 'RECHAZADO')
    expect(await res.json()).toMatchObject({ estado: 'APROBADO', intentos: 1 })
    expect((await cobros(c.codigo))[0].intentos).toBe(3)
    expect(await pago(c.codigo)).toBe('aprobado_simulado')
  })

  it('si se pierde la respuesta, el pedido ya quedó pagado en la base', async () => {
    const c = await comprar({ metodo_pago: 'pago_simulado' })
    const sinRespuesta: Dependencias = {
      ...deps,
      rpc: async (n, a) => {
        const r = await rpc(n, a)
        return n === 'pasarela_pagar_pedido' ? { data: null, error: { message: 'red caida' } } : r
      },
    }
    expect((await pagar(c.codigo, 'APROBADO', {}, sinRespuesta)).status).toBe(502)
    expect(await pago(c.codigo)).toBe('aprobado_simulado')
    expect(await cobros(c.codigo)).toHaveLength(1)
  })

  it('un pago pendiente deja el pedido pendiente hasta que gerencia lo confirma', async () => {
    const c = await comprar({ metodo_pago: 'pago_simulado' })
    const res = await pagar(c.codigo, 'PENDIENTE', { metodo_pago: 'TARJETA_CREDITO' })
    expect(res.status).toBe(202)
    const cuerpo = await res.json()
    expect(cuerpo).toMatchObject({ estado: 'PENDIENTE', codigo_respuesta: 'SIM_PEND' })
    expect(await pago(c.codigo)).toBe('pendiente')
    // Volver a pagar no crea otro cobro: devuelve el estado actual.
    expect((await (await pagar(c.codigo, 'APROBADO')).json()).estado).toBe('PENDIENTE')
    expect(await cobros(c.codigo)).toHaveLength(1)

    const conf = await como(db, gerencia, `select public.pasarela_panel_confirmar($1::uuid, 'APROBADO')`, [cuerpo.id_transaccion])
    expect(conf.error).toBeNull()
    expect(await pago(c.codigo)).toBe('aprobado_simulado')
    expect((await pagar(c.codigo, 'APROBADO')).status).toBe(400)
  })

  it('cancelar un pago pendiente rechaza el pedido', async () => {
    const c = await comprar({ metodo_pago: 'pago_simulado' })
    const { id_transaccion } = await (await pagar(c.codigo, 'PENDIENTE')).json()
    expect((await como(db, dueno, 'select public.pasarela_panel_cancelar($1::uuid)', [id_transaccion])).error).toBeNull()
    expect(await pago(c.codigo)).toBe('rechazado_simulado')
    expect((await cobros(c.codigo))[0].estado_pago).toBe('CANCELADO')
  })

  it('un código inventado falla y nadie aprueba un pedido sin pasar por la pasarela', async () => {
    expect((await pagar('NOEXISTE0000', 'APROBADO')).status).toBe(400)
    expect((await como(db, anon, `select public.pasarela_pagar_pedido('x', 'PSE', 'APROBADO')`)).error).toMatch(/permission denied/)
    expect((await como(db, asesorA, `select public.pasarela_pagar_pedido('x', 'PSE', 'APROBADO')`)).error).toMatch(/permission denied/)
    expect((await como(db, servicio, `select public.simular_pago('x', true)`)).error).toMatch(/permission denied/)
  })
})

describe('Panel del dueño', () => {
  const producto = (extra = {}) =>
    JSON.stringify({
      sku: 'ZX-100', nombre: 'Producto nuevo', categoria: 'Otros', precio_cop: 50000, marca: 'X', referencia: 'REF-ZX',
      compatibilidad_texto: '', especificacion: '', garantia_meses: 3, stock_minimo: 1, ubicacion: '', ...extra,
    })
  const guardar = (a: Actor, p = producto()) => como(db, a, 'select public.dueno_guardar_producto($1::jsonb)', [p])
  const catalogo = async (sku: string) =>
    (await como<Record<string, unknown>>(db, anon, 'select * from public.catalogo_publico where sku = $1', [sku])).rows[0]

  it.each([['asesor', asesorA], ['bodega', bodega], ['coordinadora', coordinadora], ['gerencia', gerencia], ['anónimo', anon]])(
    '%s no puede editar productos',
    async (_n, a) => {
      expect((await guardar(a)).error).toBeTruthy()
    },
  )

  it('agrega un producto, sin afirmar compatibilidad', async () => {
    expect((await guardar(dueno)).error).toBeNull()
    const p = await catalogo('ZX-100')
    expect(p.precio_cop).toBe(50000)
    expect(p.requiere_asesor).toBe(true)
    expect(p.disponibilidad).toBe('Confirmar con asesor')
  })

  it('edita el precio y el servidor cobra el nuevo', async () => {
    await guardar(dueno, producto({ precio_cop: 60000 }))
    const c = await comprar({ items: [{ sku: 'ZX-100', cantidad: 1 }] })
    expect(c.total_cop).toBe(60000)
  })

  it('agrega y quita stock con movimiento registrado', async () => {
    expect((await como(db, dueno, `select public.bodega_registrar_movimiento('ZX-100', 10, 'entrada', 'Compra')`)).error).toBeNull()
    expect((await catalogo('ZX-100')).disponibilidad).toBe('Disponible')
    expect((await como(db, dueno, `select public.bodega_registrar_movimiento('ZX-100', 9, 'salida', 'Ajuste')`)).error).toBeNull()
    expect((await catalogo('ZX-100')).disponibilidad).toBe('Pocas unidades')
    expect((await como(db, dueno, 'update public.productos set precio_cop = 1')).error).toMatch(/permission denied/)
  })

  it('quita un producto del catálogo sin borrarlo', async () => {
    expect((await como(db, dueno, `select public.dueno_producto_activo('ZX-100', false)`)).error).toBeNull()
    expect(await catalogo('ZX-100')).toBeUndefined()
    const lista = await como<{ r: { sku: string; activo: boolean }[] }>(db, dueno, 'select public.dueno_productos() as r')
    expect(lista.rows[0].r.find((x) => x.sku === 'ZX-100')?.activo).toBe(false)
    const res = await manejarCrearSolicitud(peticion({ ...solicitudBase({ items: [{ sku: 'ZX-100', cantidad: 1 }] }), sitio_web: '' }), deps)
    expect(res.status).toBe(400)
  })

  it('no puede aprobar descuentos: sigue siendo exclusivo de la coordinadora', async () => {
    const s = await crearSolicitud(db)
    await como(db, asesorA, 'select public.panel_tomar($1)', [s.id])
    await como(db, asesorA, `select public.descuento_solicitar($1, 10, 'Volumen')`, [s.id])
    const d = await como<{ id: string }>(db, servicio, 'select id from public.descuentos where solicitud_id = $1', [s.id])
    expect((await como(db, dueno, 'select public.descuento_resolver($1, true)', [d.rows[0].id])).error).toMatch(/no_autorizado/)
  })

  it('ve el teléfono enmascarado en la bandeja', async () => {
    await crearSolicitud(db, { telefono: '3000003131' })
    const r = await como<{ r: unknown }>(db, dueno, 'select public.panel_bandeja() as r')
    expect(r.error).toBeNull()
    expect(JSON.stringify(r.rows[0].r)).not.toContain('3000003131')
  })

  it('ve la cartera RFM de gerencia; los demás roles internos no', async () => {
    const r = await como<{ r: { cliente_codigo: string }[] }>(db, dueno, 'select public.gerencia_rfm_cartera() as r')
    expect(r.error).toBeNull()
    expect(r.rows[0].r).toHaveLength(10)
    expect(r.rows[0].r.at(-1)?.cliente_codigo).toBe('CLI-P04')
    expect((await como(db, gerencia, 'select public.gerencia_rfm_cartera()')).error).toBeNull()
    for (const a of [asesorA, bodega, coordinadora]) {
      expect((await como(db, a, 'select public.gerencia_rfm_cartera()')).error).toMatch(/no_autorizado/)
    }
    expect((await como(db, { rol: 'authenticated', uid: USUARIOS.dueno, aal: 'aal1' }, 'select public.gerencia_rfm_cartera()')).error).toMatch(/no_autorizado/)
  })
})

describe('Datos del caso en el panel del dueño', () => {
  it('trae los 7 archivos completos', async () => {
    const r = await como<{ r: Record<string, unknown[]> }>(db, dueno, 'select public.dueno_datos() as r')
    expect(r.error).toBeNull()
    const d = r.rows[0].r
    expect(Object.keys(d).sort()).toEqual(['campanas', 'cotizaciones', 'inventario', 'pqr', 'productos', 'publicaciones', 'ventas'])
    expect(d.cotizaciones).toHaveLength(96)
    expect(d.ventas).toHaveLength(44)
    expect(d.productos).toHaveLength(12)
  })

  it('no contiene clientes ni interacciones', async () => {
    const r = await como<{ r: Record<string, unknown[]> }>(db, dueno, 'select public.dueno_datos() as r')
    const d = r.rows[0].r
    expect(d.clientes).toBeUndefined()
    expect(d.interacciones).toBeUndefined()
    const texto = JSON.stringify(d)
    expect(texto).not.toContain('cliente_id')
    expect(texto).not.toContain('Wilson Restrepo')
  })

  it.each([['anónimo', anon], ['asesor', asesorA], ['bodega', bodega], ['coordinadora', coordinadora], ['gerencia', gerencia]])(
    '%s no accede',
    async (_n, a) => {
      expect((await como(db, a, 'select public.dueno_datos()')).error).toBeTruthy()
      expect((await como(db, a, 'select public.dueno_compras()')).error).toBeTruthy()
      const directo = await como(db, a, 'select * from public.caso_datos')
      expect(directo.error !== null || directo.rows.length === 0).toBe(true)
    },
  )

  it('las compras registran inicio y fin, sin datos de contacto', async () => {
    const s = await crearSolicitud(db, { telefono: '3000004141', nombre: '[TEST] Compras' })
    await como(db, asesorA, 'select public.panel_tomar($1)', [s.id])
    await como(db, asesorA, `select public.panel_cambiar_estado($1, 'perdida', 'Precio')`, [s.id])
    const r = await como<{ r: { codigo: string; empezo: string; termino: string | null; estado: string }[] }>(db, dueno, 'select public.dueno_compras() as r')
    expect(r.error).toBeNull()
    const fila = r.rows[0].r.find((x) => x.codigo === s.codigo)!
    expect(fila.empezo).toBeTruthy()
    expect(fila.termino).toBeTruthy()
    const texto = JSON.stringify(r.rows[0].r)
    expect(texto).not.toContain('3000004141')
    expect(texto).not.toContain('[TEST] Compras')
  })

  it('una compra en curso no tiene fecha de fin', async () => {
    const s = await crearSolicitud(db)
    const r = await como<{ r: { codigo: string; termino: string | null }[] }>(db, dueno, 'select public.dueno_compras() as r')
    expect(r.rows[0].r.find((x) => x.codigo === s.codigo)?.termino).toBeNull()
  })
})

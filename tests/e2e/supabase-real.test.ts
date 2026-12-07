// Corre contra el proyecto real: PostgREST, Auth con TOTP y Edge Functions desplegadas.
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { randomBytes } from 'node:crypto'
import { authenticator } from 'otplib'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

const URL_BASE = process.env.SUPABASE_URL ?? ''
const ANON = process.env.SUPABASE_ANON_KEY ?? ''
const SERVICE = process.env.SUPABASE_SERVICE_ROLE_KEY ?? ''
const SITIO = process.env.E2E_SITE_URL ?? ''

if (!URL_BASE || !ANON || !SERVICE) {
  throw new Error('Faltan SUPABASE_URL, SUPABASE_ANON_KEY o SUPABASE_SERVICE_ROLE_KEY en ~/.carsystem/.env.test.local')
}

const opciones = { auth: { persistSession: false, autoRefreshToken: false } }
const nuevoCliente = (clave = ANON) => createClient(URL_BASE, clave, opciones)

const admin = nuevoCliente(SERVICE)
const anon = nuevoCliente()

type Usuario = { id: string; cliente: SupabaseClient }
const creados: string[] = []

async function crearUsuario(rol: string): Promise<Usuario> {
  const email = `e2e-${rol}-${randomBytes(4).toString('hex')}@example.com`
  const password = randomBytes(24).toString('base64url')
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true })
  if (error) throw error
  creados.push(data.user.id)
  const r = await admin.from('user_roles').insert({ user_id: data.user.id, rol, nombre_visible: `[TEST] ${rol}` })
  if (r.error) throw r.error

  const cliente = nuevoCliente()
  const login = await cliente.auth.signInWithPassword({ email, password })
  if (login.error) throw login.error
  const enroll = await cliente.auth.mfa.enroll({ factorType: 'totp' })
  if (enroll.error) throw enroll.error
  const v = await cliente.auth.mfa.challengeAndVerify({
    factorId: enroll.data.id,
    code: authenticator.generate(enroll.data.totp.secret),
  })
  if (v.error) throw v.error
  return { id: data.user.id, cliente }
}

const funcion = (nombre: string, cuerpo: unknown, cabeceras: Record<string, string> = {}) =>
  fetch(`${URL_BASE}/functions/v1/${nombre}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', apikey: ANON, ...cabeceras },
    body: JSON.stringify(cuerpo),
  })

const base = (extra: Record<string, unknown> = {}) => ({
  nombre: '[TEST] Cliente E2E',
  telefono: '3000007777',
  vehiculo: 'Chevrolet Sail 2016',
  tipo_cliente: 'particular',
  autoriza_datos: true,
  autoriza_marketing: false,
  version_aviso: 'v1-2026-11',
  campana: null,
  metodo_pago: 'contra_entrega',
  items: [{ sku: 'FI-602', cantidad: 2 }],
  sitio_web: '',
  ...extra,
})

async function limpiarLimites() {
  await admin.from('limites_peticiones').delete().neq('clave', '')
  await admin.from('intentos_seguimiento').delete().neq('clave', '')
}

async function crearSolicitud(extra: Record<string, unknown> = {}) {
  await limpiarLimites()
  const res = await funcion('crear-solicitud', base(extra))
  expect(res.status).toBe(200)
  const cuerpo = (await res.json()) as { codigo: string; total_cop: number }
  const fila = await admin.from('solicitudes').select('id').eq('codigo', cuerpo.codigo).single()
  return { ...cuerpo, id: fila.data!.id as string }
}

let asesorA: Usuario
let asesorB: Usuario
let bodega: Usuario
let coordinadora: Usuario
let gerencia: Usuario

beforeAll(async () => {
  ;[asesorA, asesorB, bodega, coordinadora, gerencia] = await Promise.all(
    ['asesor', 'asesor', 'bodega', 'coordinadora', 'gerencia'].map(crearUsuario),
  )
})

afterAll(async () => {
  for (const id of creados) await admin.auth.admin.deleteUser(id)
  await limpiarLimites()
})

describe('1 · anónimo', () => {
  it.each(['solicitudes', 'solicitud_contacto', 'solicitud_items', 'producto_privado', 'productos', 'movimientos_stock', 'audit_log', 'user_roles', 'consentimientos', 'descuentos'])(
    'no lee %s',
    async (tabla) => {
      const r = await anon.from(tabla).select('*').limit(1)
      expect(r.error).not.toBeNull()
      expect(r.data ?? []).toHaveLength(0)
    },
  )

  it('la vista no expone costo, proveedor ni stock exacto', async () => {
    const r = await anon.from('catalogo_publico').select('*')
    expect(r.error).toBeNull()
    expect(r.data).toHaveLength(12)
    const columnas = Object.keys(r.data![0])
    for (const c of ['costo_promedio_cop', 'proveedor', 'saldo', 'stock_minimo', 'ubicacion']) expect(columnas).not.toContain(c)
  })

  it('no ejecuta funciones internas', async () => {
    expect((await anon.rpc('crear_solicitud_publica', { p: {} })).error).not.toBeNull()
    expect((await anon.rpc('panel_bandeja')).error).not.toBeNull()
    expect((await anon.rpc('consultar_seguimiento', { p_codigo: 'x', p_ultimos4: '1', p_ip_hash: 'y' })).error).not.toBeNull()
  })

})

describe('Tienda', () => {
  async function registrarCliente() {
    const c = nuevoCliente()
    const r = await c.auth.signUp({ email: `e2e.cliente.${randomBytes(4).toString('hex')}@gmail.com`, password: randomBytes(24).toString('base64url') })
    if (r.error) throw r.error
    creados.push(r.data.user!.id)
    const p = await c.rpc('cliente_registrar', {
      p: { nombre: '[TEST] Cliente', telefono: '3000005050', tipo: 'taller', autoriza_datos: true, version_aviso: 'v1-2026-11' },
    })
    if (p.error) throw p.error
    return { cliente: c, id: r.data.user!.id, token: r.data.session!.access_token }
  }
  const comprar = async (extra: Record<string, unknown>, token?: string) => {
    await limpiarLimites()
    const res = await funcion('crear-solicitud', base(extra), token ? { Authorization: `Bearer ${token}` } : {})
    expect(res.status).toBe(200)
    return (await res.json()) as { codigo: string; total_cop: number; descuento_tipo: string | null }
  }
  const pedido25 = { items: [{ sku: 'FI-602', cantidad: 25 }] }

  it('un cliente registrado no obtiene acceso interno', async () => {
    const { cliente } = await registrarCliente()
    expect((await cliente.rpc('panel_bandeja')).error).not.toBeNull()
    expect((await cliente.rpc('dueno_productos')).error).not.toBeNull()
    expect((await cliente.rpc('dueno_datos')).error).not.toBeNull()
    expect((await cliente.from('solicitudes').select('*')).data).toHaveLength(0)
  })

  it('mayorista: 20 % solo con cuenta y más de 24 unidades', async () => {
    const { token } = await registrarCliente()
    const invitado = await comprar({ ...pedido25, modo_mayorista: true })
    expect(invitado.total_cop).toBe(25 * 67000)
    const falso = await comprar({ ...pedido25, modo_mayorista: true }, 'token.falso.x')
    expect(falso.total_cop).toBe(25 * 67000)
    const c = await comprar({ ...pedido25, modo_mayorista: true }, token)
    expect(c.descuento_tipo).toBe('mayorista')
    expect(c.total_cop).toBe(1340000)
  })

  it('bienvenida: 5 % una sola vez', async () => {
    const { token } = await registrarCliente()
    expect((await comprar({}, token)).total_cop).toBe(127300)
    expect((await comprar({}, token)).total_cop).toBe(134000)
  })

  it('un cliente no ve pedidos de otro', async () => {
    const a = await registrarCliente()
    const b = await registrarCliente()
    const compra = await comprar({}, a.token)
    expect(JSON.stringify((await a.cliente.rpc('cliente_mis_pedidos')).data)).toContain(compra.codigo)
    expect(JSON.stringify((await b.cliente.rpc('cliente_mis_pedidos')).data)).not.toContain(compra.codigo)
  })

  it('la pasarela confirma el pago una sola vez y contra entrega no pasa por ella', async () => {
    const s = await comprar({ metodo_pago: 'pago_simulado' })
    const res = await funcion('pagar', { codigo: s.codigo, metodo_pago: 'PSE', simulacion: 'ERROR_TEMPORAL' })
    expect(res.status).toBe(200)
    expect(await res.json()).toMatchObject({ estado: 'APROBADO', intentos: 2 })
    expect((await funcion('pagar', { codigo: s.codigo, metodo_pago: 'PSE', simulacion: 'RECHAZADO' })).status).toBe(400)
    const c = await comprar({ metodo_pago: 'contra_entrega' })
    expect((await funcion('pagar', { codigo: c.codigo, metodo_pago: 'PSE', simulacion: 'APROBADO' })).status).toBe(400)
  })

  it('el dueño gestiona productos y ve los datos; otros roles no', async () => {
    const dueno = await crearUsuario('dueno')
    const sku = `ZT-${String(Math.floor(Math.random() * 900) + 100)}`
    expect((await dueno.cliente.rpc('dueno_guardar_producto', {
      p: { sku, nombre: '[TEST] Producto', categoria: 'Prueba', precio_cop: 1000, marca: 'T', referencia: `REF-${sku}`, garantia_meses: 0, stock_minimo: 0 },
    })).error).toBeNull()
    expect((await anon.from('catalogo_publico').select('sku').eq('sku', sku)).data).toHaveLength(1)
    expect((await dueno.cliente.rpc('dueno_producto_activo', { p_sku: sku, p_activo: false })).error).toBeNull()
    expect((await anon.from('catalogo_publico').select('sku').eq('sku', sku)).data).toHaveLength(0)

    const datos = await dueno.cliente.rpc('dueno_datos')
    expect(datos.error).toBeNull()
    expect(datos.data.cotizaciones).toHaveLength(96)
    expect(datos.data.clientes).toBeUndefined()
    expect((await dueno.cliente.rpc('dueno_compras')).error).toBeNull()

    expect((await asesorA.cliente.rpc('dueno_datos')).error).not.toBeNull()
    expect((await coordinadora.cliente.rpc('dueno_guardar_producto', { p: {} })).error).not.toBeNull()
    expect((await anon.from('caso_datos').select('*')).error).not.toBeNull()
  })
})

describe('2 · IDOR', () => {
  it('un asesor no ve ni opera lo asignado a otro', async () => {
    const s = await crearSolicitud()
    expect((await asesorA.cliente.rpc('panel_tomar', { p_id: s.id })).error).toBeNull()
    expect((await asesorB.cliente.rpc('panel_detalle', { p_id: s.id })).error).not.toBeNull()
    expect((await asesorB.cliente.from('solicitudes').select('*').eq('id', s.id)).data).toHaveLength(0)
    expect((await asesorB.cliente.rpc('panel_cambiar_estado', { p_id: s.id, p_estado: 'en_revision' })).error).not.toBeNull()
    expect((await asesorA.cliente.rpc('panel_detalle', { p_id: s.id })).error).toBeNull()
  })
})

describe('3 · precio', () => {
  it('alterar el precio no cambia el total', async () => {
    await limpiarLimites()
    const res = await funcion('crear-solicitud', {
      ...base({ items: [{ sku: 'FI-602', cantidad: 2, precio_unitario_cop: 1, precio: 1 }] }),
      total_cop: 1, subtotal_cop: 1, descuento_cop: 999999,
    })
    expect(res.status).toBe(200)
    const cuerpo = (await res.json()) as { codigo: string; total_cop: number }
    expect(cuerpo.total_cop).toBe(134000)
    const fila = await admin.from('solicitudes').select('total_cop,descuento_cop').eq('codigo', cuerpo.codigo).single()
    expect(fila.data).toEqual({ total_cop: 134000, descuento_cop: 0 })
  })
})

describe('4 · descuentos', () => {
  it('un asesor no aprueba; la coordinadora sí', async () => {
    const s = await crearSolicitud()
    await asesorA.cliente.rpc('panel_tomar', { p_id: s.id })
    expect((await asesorA.cliente.rpc('descuento_solicitar', { p_id: s.id, p_porcentaje: 10, p_motivo: 'Volumen' })).error).toBeNull()
    const d = await admin.from('descuentos').select('id').eq('solicitud_id', s.id).single()

    expect((await asesorA.cliente.rpc('descuento_resolver', { p_descuento: d.data!.id, p_aprobar: true })).error).not.toBeNull()
    expect((await asesorA.cliente.from('descuentos').update({ estado: 'aprobado' }).eq('id', d.data!.id)).error).not.toBeNull()
    expect((await admin.from('solicitudes').select('total_cop').eq('id', s.id).single()).data!.total_cop).toBe(134000)

    expect((await coordinadora.cliente.rpc('descuento_resolver', { p_descuento: d.data!.id, p_aprobar: true })).error).toBeNull()
    expect((await admin.from('solicitudes').select('total_cop').eq('id', s.id).single()).data!.total_cop).toBe(120600)
  })
})

describe('5 · bodega y teléfonos', () => {
  it('bodega no ve teléfonos por ningún camino', async () => {
    const s = await crearSolicitud({ telefono: '3000006655' })
    expect((await bodega.cliente.from('solicitud_contacto').select('*')).error).not.toBeNull()
    expect((await bodega.cliente.rpc('panel_detalle', { p_id: s.id })).error).not.toBeNull()
    expect((await bodega.cliente.rpc('panel_bandeja')).error).not.toBeNull()
    const cola = await bodega.cliente.rpc('bodega_cola')
    expect(cola.error).toBeNull()
    expect(JSON.stringify(cola.data)).not.toContain('6655')
  })

  it('gerencia solo obtiene agregados', async () => {
    expect((await gerencia.cliente.from('solicitudes').select('*')).data).toHaveLength(0)
    expect((await gerencia.cliente.rpc('panel_bandeja')).error).not.toBeNull()
    expect((await gerencia.cliente.rpc('gerencia_indicadores')).error).toBeNull()
  })

  it('un usuario no cambia su propio rol', async () => {
    const r = await asesorA.cliente.from('user_roles').update({ rol: 'coordinadora' }).eq('user_id', asesorA.id)
    expect(r.error).not.toBeNull()
    expect((await admin.from('user_roles').select('rol').eq('user_id', asesorA.id).single()).data!.rol).toBe('asesor')
  })

  it('sin MFA no hay acceso', async () => {
    const email = `e2e-aal1-${randomBytes(4).toString('hex')}@example.com`
    const password = randomBytes(24).toString('base64url')
    const u = await admin.auth.admin.createUser({ email, password, email_confirm: true })
    creados.push(u.data.user!.id)
    await admin.from('user_roles').insert({ user_id: u.data.user!.id, rol: 'coordinadora', nombre_visible: '[TEST] aal1' })
    const c = nuevoCliente()
    await c.auth.signInWithPassword({ email, password })
    expect((await c.rpc('panel_bandeja')).error).not.toBeNull()
    expect((await c.from('solicitudes').select('*')).data).toHaveLength(0)
  })
})

describe('6 · auditoría', () => {
  it.each([
    ['coordinadora', () => coordinadora.cliente],
    ['service_role', () => admin],
  ])('%s no la edita ni la borra', async (_n, cliente) => {
    const u = await cliente().from('audit_log').update({ accion: 'x' }).gt('id', 0)
    expect(u.error).not.toBeNull()
    const d = await cliente().from('audit_log').delete().gt('id', 0)
    expect(d.error).not.toBeNull()
  })

  it('registra los cambios', async () => {
    const s = await crearSolicitud()
    await asesorA.cliente.rpc('panel_tomar', { p_id: s.id })
    const r = await coordinadora.cliente.from('audit_log').select('*').eq('tabla', 'solicitudes').eq('registro_id', s.id).eq('accion', 'UPDATE').order('id', { ascending: false }).limit(1)
    expect(r.data![0].actor).toBe(asesorA.id)
    expect(r.data![0].actor_rol).toBe('asesor')
    expect(r.data![0].valor_nuevo.asesor_id).toBe(asesorA.id)
    expect(r.data![0].valor_anterior.asesor_id).toBeNull()
  })
})

describe('7 · XSS', () => {
  it('el payload viaja como dato literal', async () => {
    const payload = '<img src=x onerror=alert(1)>'
    const s = await crearSolicitud({ nombre: payload })
    await asesorA.cliente.rpc('panel_tomar', { p_id: s.id })
    const r = await asesorA.cliente.rpc('panel_detalle', { p_id: s.id })
    expect(r.data.nombre).toBe(payload)
  })
})

describe('8 · seguimiento', () => {
  it('se bloquea tras 5 intentos con error idéntico', async () => {
    const s = await crearSolicitud({ telefono: '3000008888' })
    await limpiarLimites()
    const correcto = await funcion('consultar-seguimiento', { codigo: s.codigo, ultimos4: '8888' })
    expect(correcto.status).toBe(200)

    let mensaje = ''
    for (let i = 0; i < 5; i++) {
      const res = await funcion('consultar-seguimiento', { codigo: s.codigo, ultimos4: '0000' })
      expect(res.status).toBe(400)
      mensaje = ((await res.json()) as { error: string }).error
    }
    const bloqueado = await funcion('consultar-seguimiento', { codigo: s.codigo, ultimos4: '8888' })
    expect(bloqueado.status).toBe(400)
    expect(((await bloqueado.json()) as { error: string }).error).toBe(mensaje)
  })
})

describe('9 · autorización', () => {
  it('sin autorización no se crea', async () => {
    await limpiarLimites()
    const res = await funcion('crear-solicitud', base({ autoriza_datos: false }))
    expect(res.status).toBe(400)
  })
})

describe('WhatsApp', () => {
  it('solo el asesor asignado obtiene el teléfono', async () => {
    const s = await crearSolicitud({ telefono: '3000007171' })
    expect((await asesorA.cliente.rpc('panel_whatsapp', { p_id: s.id })).error).not.toBeNull()
    await asesorA.cliente.rpc('panel_tomar', { p_id: s.id })
    const propio = await asesorA.cliente.rpc('panel_whatsapp', { p_id: s.id })
    expect(propio.error).toBeNull()
    expect(propio.data.telefono).toBe('3000007171')
    expect((await asesorB.cliente.rpc('panel_whatsapp', { p_id: s.id })).error).not.toBeNull()
    expect((await bodega.cliente.rpc('panel_whatsapp', { p_id: s.id })).error).not.toBeNull()
    expect((await coordinadora.cliente.rpc('panel_whatsapp', { p_id: s.id })).error).not.toBeNull()
    expect((await anon.rpc('panel_whatsapp', { p_id: s.id })).error).not.toBeNull()
    const a = await coordinadora.cliente.from('audit_log').select('actor').eq('accion', 'VER_TELEFONO').eq('registro_id', s.id)
    expect(a.data).toEqual([{ actor: asesorA.id }])
  })
})

describe('Plataforma', () => {
  it('el límite por IP no se evade falsificando X-Forwarded-For', async () => {
    await limpiarLimites()
    let ultimo = 0
    for (let i = 0; i < 11; i++) {
      const res = await funcion('crear-solicitud', base({ autoriza_datos: false }), { 'X-Forwarded-For': `203.0.113.${i}` })
      ultimo = res.status
    }
    await limpiarLimites()
    expect(ultimo).toBe(429)
  })

  it('el campo trampa no guarda nada', async () => {
    await limpiarLimites()
    const res = await funcion('crear-solicitud', base({ sitio_web: 'http://spam' }))
    const cuerpo = (await res.json()) as { codigo: string }
    expect(res.status).toBe(200)
    expect((await admin.from('solicitudes').select('id').eq('codigo', cuerpo.codigo)).data).toHaveLength(0)
  })

  it.skipIf(!SITIO)('el sitio desplegado envía las cabeceras', async () => {
    const res = await fetch(SITIO)
    for (const h of ['content-security-policy', 'strict-transport-security', 'x-frame-options', 'x-content-type-options', 'referrer-policy', 'permissions-policy']) {
      expect(res.headers.get(h), h).toBeTruthy()
    }
  })
})

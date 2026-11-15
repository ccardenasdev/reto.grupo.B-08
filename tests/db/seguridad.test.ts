import type { PGlite } from '@electric-sql/pglite'
import { beforeAll, describe, expect, it } from 'vitest'
import { ERROR_GENERICO, manejarSeguimiento } from '../../supabase/functions/_shared/consultar-seguimiento'
import { manejarCrearSolicitud } from '../../supabase/functions/_shared/crear-solicitud'
import type { Dependencias, Rpc } from '../../supabase/functions/_shared/http'
import {
  anon, asesorA, asesorB, bodega, como, coordinadora, crearBase, crearSolicitud,
  gerencia, servicio, solicitudBase, USUARIOS,
} from './harness'

let db: PGlite

const TABLAS_PRIVADAS = [
  'solicitudes', 'solicitud_contacto', 'solicitud_items', 'consentimientos', 'descuentos',
  'producto_privado', 'productos', 'movimientos_stock', 'audit_log', 'user_roles',
  'compatibilidades', 'campanas', 'limites_peticiones', 'intentos_seguimiento',
]

// Conecta el código real de las Edge Functions con la base local, como service_role.
const FIRMAS: Record<string, string> = {
  consumir_limite: 'select public.consumir_limite($1, $2, $3) as r',
  crear_solicitud_publica: 'select public.crear_solicitud_publica($1::jsonb, $2::uuid) as r',
  consultar_seguimiento: 'select public.consultar_seguimiento($1, $2, $3) as r',
}
const rpc: Rpc = async (nombre, args) => {
  const valores = Object.values(args).map((v) => (typeof v === 'object' && v !== null ? JSON.stringify(v) : v))
  const r = await como<{ r: unknown }>(db, servicio, FIRMAS[nombre], valores)
  return r.error ? { data: null, error: { message: r.error } } : { data: r.rows[0].r, error: null }
}
const deps = (): Dependencias => ({ rpc, salt: 'sal-de-prueba', origenes: [], obtenerUsuario: async () => null })

const peticion = (cuerpo: unknown, ip = '203.0.113.10') =>
  new Request('http://local/fn', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'cf-connecting-ip': ip },
    body: JSON.stringify(cuerpo),
  })

const contarSolicitudes = async () => {
  const r = await como<{ n: string }>(db, servicio, 'select count(*) as n from public.solicitudes')
  return Number(r.rows[0].n)
}

beforeAll(async () => {
  db = await crearBase()
})

describe('1 · el anónimo no accede a datos sensibles', () => {
  it.each(TABLAS_PRIVADAS)('no puede leer %s', async (tabla) => {
    const r = await como(db, anon, `select * from public.${tabla} limit 1`)
    expect(r.error).toMatch(/permission denied/)
  })

  it('la vista pública no contiene campos sensibles', async () => {
    const r = await como<Record<string, unknown>>(db, anon, 'select * from public.catalogo_publico')
    expect(r.rows).toHaveLength(12)
    const columnas = Object.keys(r.rows[0])
    for (const prohibida of ['costo_promedio_cop', 'proveedor', 'saldo', 'stock_minimo', 'stock_fisico', 'ubicacion']) {
      expect(columnas).not.toContain(prohibida)
    }
    const volcado = JSON.stringify(r.rows)
    expect(volcado).not.toContain('Distribuidora Andina')
    expect(volcado).not.toContain('Estantería')
    for (const fila of r.rows) {
      expect(['Disponible', 'Pocas unidades', 'Confirmar con asesor']).toContain(fila.disponibilidad)
    }
  })

  it.each([
    "public.crear_solicitud_publica('{}'::jsonb)",
    "public.consultar_seguimiento('x', '1234', 'y')",
    "public.consumir_limite('x', 1, 1)",
    'public.panel_bandeja()',
    'public.gerencia_indicadores()',
  ])('no puede ejecutar %s', async (llamada) => {
    const r = await como(db, anon, `select ${llamada}`)
    expect(r.error).toMatch(/permission denied/)
  })
})

describe('2 · IDOR: no se ve un registro ajeno cambiando el ID', () => {
  it('el asesor B no ve por ningún camino lo asignado al asesor A', async () => {
    const s = await crearSolicitud(db, { nombre: '[TEST] Ajeno' })
    expect((await como(db, asesorA, 'select public.panel_tomar($1)', [s.id])).error).toBeNull()

    expect((await como(db, asesorB, 'select public.panel_detalle($1)', [s.id])).error).toMatch(/no_autorizado/)
    expect((await como(db, asesorB, 'select * from public.solicitudes where id = $1', [s.id])).rows).toHaveLength(0)
    expect((await como(db, asesorB, 'select * from public.solicitud_items where solicitud_id = $1', [s.id])).rows).toHaveLength(0)
    expect((await como(db, asesorB, `select public.panel_cambiar_estado($1, 'en_revision')`, [s.id])).error).toMatch(/no_autorizado/)
    expect((await como(db, asesorB, 'select public.panel_tomar($1)', [s.id])).error).toMatch(/no_autorizado/)

    const bandeja = await como<{ r: { id: string }[] }>(db, asesorB, 'select public.panel_bandeja() as r')
    expect(bandeja.rows[0].r.map((x) => x.id)).not.toContain(s.id)

    const propia = await como(db, asesorA, 'select public.panel_detalle($1)', [s.id])
    expect(propia.error).toBeNull()
  })

  it('un ID inexistente da el mismo error que uno ajeno', async () => {
    const r = await como(db, asesorB, 'select public.panel_detalle($1)', ['11111111-1111-4111-8111-111111111111'])
    expect(r.error).toMatch(/no_autorizado/)
  })

  it('sin MFA (aal1) no hay acceso', async () => {
    const aal1 = { rol: 'authenticated' as const, uid: USUARIOS.coordinadora, aal: 'aal1' as const }
    expect((await como(db, aal1, 'select public.panel_bandeja()')).error).toMatch(/no_autorizado/)
    expect((await como(db, aal1, 'select * from public.solicitudes')).rows).toHaveLength(0)
  })
})

describe('3 · alterar el precio desde el navegador no cambia el total', () => {
  it('el manejador ignora precio, total y descuento enviados', async () => {
    const res = await manejarCrearSolicitud(
      peticion({
        ...solicitudBase({ items: [{ sku: 'FI-602', cantidad: 2, precio: 1, precio_unitario_cop: 1 }] }),
        sitio_web: '',
        total_cop: 1,
        subtotal_cop: 1,
        descuento_cop: 999999,
        precio_cop: 1,
      }, '203.0.113.20'),
      deps(),
    )
    expect(res.status).toBe(200)
    const cuerpo = (await res.json()) as { codigo: string; total_cop: number }
    expect(cuerpo.total_cop).toBe(134000)

    const r = await como<{ total_cop: string; descuento_cop: string; precio_unitario_cop: number }>(
      db, servicio,
      `select s.total_cop, s.descuento_cop, i.precio_unitario_cop
       from public.solicitudes s join public.solicitud_items i on i.solicitud_id = s.id where s.codigo = $1`,
      [cuerpo.codigo],
    )
    expect(Number(r.rows[0].total_cop)).toBe(134000)
    expect(Number(r.rows[0].descuento_cop)).toBe(0)
    expect(r.rows[0].precio_unitario_cop).toBe(67000)
  })

  it('el trigger reemplaza el precio aunque se inserte directo con service_role', async () => {
    const s = await crearSolicitud(db)
    await como(db, servicio, `insert into public.solicitud_items (solicitud_id, sku, cantidad, precio_unitario_cop) values ($1, 'FR-101', 1, 1)`, [s.id])
    const r = await como<{ precio_unitario_cop: number }>(db, servicio, `select precio_unitario_cop from public.solicitud_items where solicitud_id = $1 and sku = 'FR-101'`, [s.id])
    expect(r.rows[0].precio_unitario_cop).toBe(128000)
  })

  it('un usuario autenticado no puede escribir totales directamente', async () => {
    const s = await crearSolicitud(db)
    const r = await como(db, coordinadora, 'update public.solicitudes set total_cop = 1 where id = $1', [s.id])
    expect(r.error).toMatch(/permission denied/)
  })
})

describe('4 · descuentos: solo la coordinadora', () => {
  const preparar = async () => {
    const s = await crearSolicitud(db)
    await como(db, asesorA, 'select public.panel_tomar($1)', [s.id])
    const sol = await como(db, asesorA, `select public.descuento_solicitar($1, 10, 'Volumen')`, [s.id])
    expect(sol.error).toBeNull()
    const d = await como<{ id: string }>(db, servicio, 'select id from public.descuentos where solicitud_id = $1', [s.id])
    return { s, descuento: d.rows[0].id }
  }
  const total = async (id: string) =>
    Number((await como<{ t: string }>(db, servicio, 'select total_cop as t from public.solicitudes where id = $1', [id])).rows[0].t)

  it.each([
    ['asesor', asesorA],
    ['bodega', bodega],
    ['gerencia', gerencia],
  ])('%s no puede aprobar', async (_n, actor) => {
    const { s, descuento } = await preparar()
    const r = await como(db, actor, 'select public.descuento_resolver($1, true)', [descuento])
    expect(r.error).toMatch(/no_autorizado/)
    expect(await total(s.id)).toBe(134000)
  })

  it('tampoco por escritura directa', async () => {
    const { descuento } = await preparar()
    const r = await como(db, asesorA, `update public.descuentos set estado = 'aprobado' where id = $1`, [descuento])
    expect(r.error).toMatch(/permission denied/)
  })

  it('service_role sin rol de coordinadora tampoco puede aprobar', async () => {
    const { descuento } = await preparar()
    const r = await como(db, servicio, `update public.descuentos set estado = 'aprobado' where id = $1`, [descuento])
    expect(r.error).toMatch(/no_autorizado/)
  })

  it('la coordinadora aprueba y el servidor recalcula', async () => {
    const { s, descuento } = await preparar()
    expect((await como(db, coordinadora, 'select public.descuento_resolver($1, true)', [descuento])).error).toBeNull()
    expect(await total(s.id)).toBe(120600)
  })
})

describe('5 · bodega no ve teléfonos', () => {
  it('sin acceso a la tabla ni a las funciones de asesor', async () => {
    const s = await crearSolicitud(db, { telefono: '3000005678' })
    expect((await como(db, bodega, 'select * from public.solicitud_contacto')).error).toMatch(/permission denied/)
    expect((await como(db, bodega, 'select public.panel_bandeja()')).error).toMatch(/no_autorizado/)
    expect((await como(db, bodega, 'select public.panel_detalle($1)', [s.id])).error).toMatch(/no_autorizado/)
    expect((await como(db, bodega, 'select * from public.solicitudes')).rows).toHaveLength(0)
  })

  it('su cola no incluye nombre, teléfono, vehículo ni código', async () => {
    const s = await crearSolicitud(db, { telefono: '3000005678', nombre: '[TEST] Oculto', vehiculo: 'Vehiculo Oculto 2016' })
    const r = await como<{ r: Record<string, unknown>[] }>(db, bodega, 'select public.bodega_cola() as r')
    expect(r.error).toBeNull()
    const volcado = JSON.stringify(r.rows[0].r)
    expect(volcado).not.toContain('5678')
    expect(volcado).not.toContain('Oculto')
    expect(volcado).not.toContain(s.codigo)
    expect(Object.keys(r.rows[0].r[0]).sort()).toEqual(['estado', 'id', 'items', 'recibida_at', 'referencia'])
  })

  it('el teléfono se enmascara según el rol', async () => {
    const s = await crearSolicitud(db, { telefono: '3000009876' })
    const tel = async (a: typeof asesorA) =>
      (await como<{ r: { telefono: string } }>(db, a, 'select public.panel_detalle($1) as r', [s.id])).rows[0].r.telefono

    expect(await tel(asesorA)).toBe('***-***-9876')
    await como(db, asesorA, 'select public.panel_tomar($1)', [s.id])
    expect(await tel(asesorA)).toBe('3000009876')
    expect(await tel(coordinadora)).toBe('***-***-9876')
  })

  it('la auditoría no guarda el teléfono completo', async () => {
    await crearSolicitud(db, { telefono: '3000004321', nombre: '[TEST] Audit' })
    const r = await como<{ v: unknown }>(db, coordinadora, `select valor_nuevo as v from public.audit_log where tabla = 'solicitud_contacto'`)
    const volcado = JSON.stringify(r.rows)
    expect(volcado).not.toContain('3000004321')
    expect(volcado).not.toContain('[TEST] Audit')
    expect(volcado).toContain('***-***-4321')
  })
})

describe('6 · auditoría inalterable', () => {
  const actores = [
    ['anon', anon], ['asesor', asesorA], ['coordinadora', coordinadora], ['service_role', servicio],
  ] as const

  it.each(actores)('%s no puede actualizar', async (_n, a) => {
    expect((await como(db, a, `update public.audit_log set accion = 'x'`)).error).toMatch(/permission denied|append_only/)
  })
  it.each(actores)('%s no puede borrar', async (_n, a) => {
    expect((await como(db, a, 'delete from public.audit_log')).error).toMatch(/permission denied|append_only/)
  })
  it.each(actores)('%s no puede vaciar', async (_n, a) => {
    expect((await como(db, a, 'truncate public.audit_log')).error).toMatch(/permission denied|append_only/)
  })
  it.each(actores)('%s no puede insertar', async (_n, a) => {
    expect((await como(db, a, `insert into public.audit_log (tabla, accion) values ('x', 'x')`)).error).toMatch(/permission denied/)
  })

  it('los triggers bloquean incluso al dueño de la tabla', async () => {
    await expect(db.exec(`update public.audit_log set accion = 'x'`)).rejects.toThrow(/append_only/)
    await expect(db.exec('delete from public.audit_log')).rejects.toThrow(/append_only/)
    await expect(db.exec('truncate public.audit_log')).rejects.toThrow(/append_only/)
  })

  it('registra actor, acción, fecha, valor anterior y nuevo', async () => {
    const s = await crearSolicitud(db)
    await como(db, asesorA, 'select public.panel_tomar($1)', [s.id])
    const r = await como<Record<string, { asesor_id: string | null } | string>>(
      db, coordinadora,
      `select * from public.audit_log where tabla = 'solicitudes' and registro_id = $1 and accion = 'UPDATE' order by id desc limit 1`,
      [s.id],
    )
    const fila = r.rows[0]
    expect(fila.actor).toBe(USUARIOS.asesorA)
    expect(fila.actor_rol).toBe('asesor')
    expect(fila.fecha).toBeTruthy()
    expect((fila.valor_anterior as { asesor_id: string | null }).asesor_id).toBeNull()
    expect((fila.valor_nuevo as { asesor_id: string | null }).asesor_id).toBe(USUARIOS.asesorA)
  })
})

describe('7 · XSS: el payload se conserva como dato inerte (ver también tests/ui)', () => {
  it('se guarda literal, sin ejecutarse ni romper la consulta', async () => {
    const payload = `<img src=x onerror=alert(1)>'); drop table public.audit_log;--`
    const s = await crearSolicitud(db, { nombre: payload.slice(0, 100) })
    await como(db, asesorA, 'select public.panel_tomar($1)', [s.id])
    const r = await como<{ r: { nombre: string } }>(db, asesorA, 'select public.panel_detalle($1) as r', [s.id])
    expect(r.rows[0].r.nombre).toBe(payload.slice(0, 100))
    expect((await como(db, coordinadora, 'select 1 from public.audit_log limit 1')).error).toBeNull()
  })
})

describe('8 · seguimiento', () => {
  const consultar = (codigo: string, ultimos4: string, ip: string) =>
    manejarSeguimiento(peticion({ codigo, ultimos4 }, ip), deps(), 0)

  it('responde con el estado y sin datos personales si todo es correcto', async () => {
    const s = await crearSolicitud(db, { telefono: '3000001111' })
    const res = await consultar(s.codigo, '1111', '198.51.100.1')
    expect(res.status).toBe(200)
    const texto = await res.text()
    expect(texto).toContain('recibida')
    expect(texto).not.toContain('3000001111')
    expect(texto).not.toContain('[TEST]')
  })

  it('todo fallo da idéntico error', async () => {
    const s = await crearSolicitud(db, { telefono: '3000002222' })
    const casos = await Promise.all([
      consultar('NOEXISTE00000', '2222', '198.51.100.2'),
      consultar(s.codigo, '0000', '198.51.100.3'),
      consultar('', '', '198.51.100.4'),
      consultar('<script>', 'abcd', '198.51.100.5'),
    ])
    for (const res of casos) {
      expect(res.status).toBe(400)
      expect(await res.json()).toEqual({ error: ERROR_GENERICO })
    }
  })

  it('tras 5 intentos fallidos se bloquea aunque luego los datos sean correctos', async () => {
    const s = await crearSolicitud(db, { telefono: '3000003333' })
    for (let i = 0; i < 5; i++) {
      const res = await consultar(s.codigo, '0000', `198.51.100.${10 + i}`)
      expect(res.status).toBe(400)
    }
    const bloqueada = await consultar(s.codigo, '3333', '198.51.100.99')
    expect(bloqueada.status).toBe(400)
    expect(await bloqueada.json()).toEqual({ error: ERROR_GENERICO })
  })

  it('el bloqueo por IP cubre el recorrido de muchos códigos', async () => {
    const ip = '198.51.100.50'
    const s = await crearSolicitud(db, { telefono: '3000004444' })
    for (let i = 0; i < 5; i++) await consultar(`NOEXISTE0000${i}`, '0000', ip)
    expect((await consultar(s.codigo, '4444', ip)).status).toBe(400)
    expect((await consultar(s.codigo, '4444', '198.51.100.51')).status).toBe(200)
  })
})

describe('9 · autorización de datos obligatoria', () => {
  it.each([
    ['false', { autoriza_datos: false }],
    ['ausente', { autoriza_datos: undefined }],
    ['texto "true"', { autoriza_datos: 'true' }],
    ['versión de aviso errada', { version_aviso: 'v0' }],
  ])('el manejador rechaza autorización %s', async (_n, cambio) => {
    const antes = await contarSolicitudes()
    const res = await manejarCrearSolicitud(
      peticion({ ...solicitudBase(), sitio_web: '', ...cambio }, `192.0.2.${Math.floor(Math.random() * 200)}`),
      deps(),
    )
    expect(res.status).toBe(400)
    expect(await contarSolicitudes()).toBe(antes)
  })

  it('la base también la rechaza si se salta el manejador', async () => {
    const r = await como(db, servicio, 'select public.crear_solicitud_publica($1::jsonb)', [
      JSON.stringify(solicitudBase({ autoriza_datos: false })),
    ])
    expect(r.error).toMatch(/datos_invalidos/)
  })

  it('guarda fecha y versión del aviso, con marketing separado', async () => {
    const s = await crearSolicitud(db, { autoriza_marketing: true })
    const r = await como<{ tipo: string; otorgado: boolean; version_aviso: string; otorgado_at: unknown }>(
      db, coordinadora, 'select * from public.consentimientos where solicitud_id = $1 order by tipo', [s.id],
    )
    expect(r.rows.map((x) => [x.tipo, x.otorgado, x.version_aviso])).toEqual([
      ['tratamiento_datos', true, 'v1-2026-11'],
      ['marketing', true, 'v1-2026-11'],
    ])
    expect(r.rows[0].otorgado_at).toBeTruthy()
  })
})

describe('Controles adicionales', () => {
  it('el campo trampa simula éxito y no guarda nada', async () => {
    const antes = await contarSolicitudes()
    const res = await manejarCrearSolicitud(peticion({ ...solicitudBase(), sitio_web: 'http://spam' }, '192.0.2.250'), deps())
    expect(res.status).toBe(200)
    expect(await contarSolicitudes()).toBe(antes)
  })

  it('el límite por IP corta tras 10 solicitudes por hora', async () => {
    const ip = '192.0.2.251'
    let ultimo = 0
    for (let i = 0; i < 11; i++) {
      ultimo = (await manejarCrearSolicitud(peticion({ ...solicitudBase(), sitio_web: '' }, ip), deps())).status
    }
    expect(ultimo).toBe(429)
    const claves = await como<{ clave: string }>(db, servicio, `select clave from public.limites_peticiones`)
    expect(JSON.stringify(claves.rows)).not.toContain(ip)
  })

  it('guarda la campaña válida y descarta una maliciosa', async () => {
    const buena = await crearSolicitud(db, { campana: 'CMP-02' })
    expect((await como<{ c: string }>(db, servicio, 'select campana_origen as c from public.solicitudes where id = $1', [buena.id])).rows[0].c).toBe('CMP-02')
    const r = await como(db, servicio, 'select public.crear_solicitud_publica($1::jsonb)', [
      JSON.stringify(solicitudBase({ campana: `<script>` })),
    ])
    expect(r.error).toMatch(/datos_invalidos/)
  })

  it('un usuario no puede cambiar su propio rol', async () => {
    const dir = await como(db, asesorA, `update public.user_roles set rol = 'coordinadora' where user_id = $1`, [USUARIOS.asesorA])
    expect(dir.error).toMatch(/permission denied/)
    await db.query(`select set_config('request.jwt.claims', $1, false)`, [JSON.stringify({ sub: USUARIOS.asesorA })])
    await expect(db.query(`update public.user_roles set rol = 'coordinadora' where user_id = $1`, [USUARIOS.asesorA])).rejects.toThrow(/no_autorizado/)
    await db.query(`select set_config('request.jwt.claims', '', false)`)
  })

  it('los tiempos no se pueden escribir a mano', async () => {
    const s = await crearSolicitud(db)
    const antes = await como<{ r: string }>(db, servicio, 'select recibida_at as r from public.solicitudes where id = $1', [s.id])
    await como(db, servicio, `update public.solicitudes set recibida_at = '2000-01-01', primera_respuesta_at = '2000-01-01', precio_enviado_at = '2000-01-01' where id = $1`, [s.id])
    const r = await como<{ r: unknown; p: unknown; e: unknown }>(db, servicio, 'select recibida_at as r, primera_respuesta_at as p, precio_enviado_at as e from public.solicitudes where id = $1', [s.id])
    expect(r.rows[0].r).toEqual(antes.rows[0].r)
    expect(r.rows[0].p).toBeNull()
    expect(r.rows[0].e).toBeNull()
  })

  it('la base sella primera respuesta y precio enviado', async () => {
    const s = await crearSolicitud(db)
    await como(db, asesorA, 'select public.panel_tomar($1)', [s.id])
    await como(db, asesorA, `select public.panel_cambiar_estado($1, 'en_revision')`, [s.id])
    await como(db, asesorA, `select public.panel_cambiar_estado($1, 'precio_enviado')`, [s.id])
    const r = await como<{ p: unknown; e: unknown }>(db, servicio, 'select primera_respuesta_at as p, precio_enviado_at as e from public.solicitudes where id = $1', [s.id])
    expect(r.rows[0].p).toBeTruthy()
    expect(r.rows[0].e).toBeTruthy()
  })

  it('perdida exige motivo', async () => {
    const s = await crearSolicitud(db)
    await como(db, asesorA, 'select public.panel_tomar($1)', [s.id])
    expect((await como(db, asesorA, `select public.panel_cambiar_estado($1, 'perdida')`, [s.id])).error).toMatch(/motivo_obligatorio/)
    expect((await como(db, asesorA, `select public.panel_cambiar_estado($1, 'perdida', 'Precio')`, [s.id])).error).toBeNull()
  })

  it('el stock solo cambia con movimientos con motivo, y estos no se editan', async () => {
    expect((await como(db, bodega, `select public.bodega_registrar_movimiento('SU-301', 2, 'entrada', '')`)).error).toMatch(/datos_invalidos/)
    expect((await como(db, asesorA, `select public.bodega_registrar_movimiento('SU-301', 2, 'entrada', 'Compra')`)).error).toMatch(/no_autorizado/)
    expect((await como(db, bodega, `select public.bodega_registrar_movimiento('SU-301', 2, 'entrada', 'Compra')`)).error).toBeNull()
    const m = await como<{ usuario_id: string }>(db, servicio, `select usuario_id from public.movimientos_stock where sku = 'SU-301' order by id desc limit 1`)
    expect(m.rows[0].usuario_id).toBe(USUARIOS.bodega)
    expect((await como(db, servicio, 'update public.movimientos_stock set cantidad = 99')).error).toMatch(/permission denied/)
    expect((await como(db, servicio, 'delete from public.movimientos_stock')).error).toMatch(/permission denied/)
    await expect(db.exec('update public.movimientos_stock set cantidad = 99')).rejects.toThrow(/append_only/)
    expect((await como(db, bodega, `select public.bodega_registrar_movimiento('SU-301', 99999, 'salida', 'Excesiva')`)).error).toBeTruthy()
  })

  it('gerencia solo obtiene agregados', async () => {
    expect((await como(db, gerencia, 'select * from public.solicitudes')).rows).toHaveLength(0)
    expect((await como(db, gerencia, 'select * from public.solicitud_items')).rows).toHaveLength(0)
    expect((await como(db, gerencia, 'select public.panel_bandeja()')).error).toMatch(/no_autorizado/)
    const r = await como<{ r: { linea_base: { tasa_cierre: number }; piloto: { solicitudes: number } } }>(db, gerencia, 'select public.gerencia_indicadores() as r')
    expect(r.error).toBeNull()
    expect(r.rows[0].r.linea_base.tasa_cierre).toBe(46)
    expect(r.rows[0].r.piloto.solicitudes).toBeGreaterThan(0)
    expect(JSON.stringify(r.rows[0].r)).not.toContain('[TEST]')
  })

  it('compatibilidad: sin años o con variante exige asesor', async () => {
    const r = await como<{ sku: string; requiere_asesor: boolean }>(db, anon, 'select sku, requiere_asesor from public.catalogo_publico')
    const lista = r.rows.filter((x) => x.requiere_asesor).map((x) => x.sku).sort()
    expect(lista).toEqual(['EL-401', 'EL-402', 'FI-601', 'FI-602', 'MO-201', 'RE-501', 'RE-502'])
    expect((await como(db, servicio, `insert into public.compatibilidades (sku, requiere_asesor) values ('FR-101', false)`)).error).toBeTruthy()
  })

  it('con stock en 0 no se afirma disponibilidad', async () => {
    await db.exec(`insert into public.productos (sku, nombre, categoria, precio_cop, marca, referencia, compatibilidad_texto, especificacion, garantia_meses, stock_minimo, ubicacion)
      values ('ZZ-999', 'Prueba', 'X', 1000, 'X', 'ZZ', 'X', 'X', 0, 1, 'X')`)
    const r = await como<{ disponibilidad: string }>(db, anon, `select disponibilidad from public.catalogo_publico where sku = 'ZZ-999'`)
    expect(r.rows[0].disponibilidad).toBe('Confirmar con asesor')
    await db.exec(`delete from public.productos where sku = 'ZZ-999'`)
  })
})

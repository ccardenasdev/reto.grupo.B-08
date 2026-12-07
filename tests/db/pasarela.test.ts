import type { PGlite } from '@electric-sql/pglite'
import { beforeAll, describe, expect, it } from 'vitest'
import { anon, asesorA, bodega, como, coordinadora, crearBase, dueno, gerencia, servicio, USUARIOS, type Actor } from './harness'

// Pasarela Carsystem Pay dentro de la base: casos portados de las pruebas del servicio original
// (tests/idempotency.test.js y tests/security-and-flows.test.js de carsystem-payment-gateway).
// PGlite tiene una sola conexión: las pruebas de peticiones simultáneas del original (3, 3b y 5b) no se
// pueden repetir aquí. En Postgres las cubre el bloqueo de la fila de idempotencia y la referencia única.

let db: PGlite
let n = 0

type Resultado = {
  status: number
  replayed: boolean
  retry_after?: number
  body: { ok: boolean; data?: Record<string, unknown> & { id_transaccion: string; estado: string }; error?: { code: string; retryable?: boolean; details?: { campo: string }[] } }
}

const referencia = () => `ORD-T${++n}`
const clave = () => `clave-prueba-${n}-${Math.random().toString(36).slice(2, 10)}`
const cuerpo = (extra: Record<string, unknown> = {}) => ({
  referencia_pago: referencia(),
  concepto: 'Pedido de prueba',
  valor: 150000,
  moneda: 'COP',
  metodo_pago: 'PSE',
  cliente: { nombre: 'Cliente Prueba', correo: 'cliente.prueba@example.com', telefono: '3001234567' },
  ...extra,
})

async function crear(k: string, b: unknown): Promise<Resultado> {
  const r = await como<{ r: Resultado }>(db, servicio, 'select public.pasarela_crear_pago($1, $2::jsonb) as r', [k, JSON.stringify(b)])
  expect(r.error).toBeNull()
  return r.rows[0].r
}
const contar = async (sql: string, params: unknown[] = []) => Number((await db.query<{ n: number }>(sql, params)).rows[0].n)
const idem = async (k: string) =>
  (await db.query<{ estado: string; intentos: number; codigo_http: number | null }>(
    'select estado, intentos, codigo_http from public.pasarela_idempotencia where idempotency_key = $1', [k],
  )).rows[0]
const historial = async (tx: string) =>
  (await db.query<{ estado_nuevo: string }>('select estado_nuevo from public.pasarela_historial where id_transaccion = $1 order by id_evento', [tx]))
    .rows.map((r) => r.estado_nuevo)

beforeAll(async () => {
  db = await crearBase()
})

describe('Pasarela: pagos con idempotencia', () => {
  it('1. una solicitud normal crea pago, transacción, historial e idempotencia', async () => {
    const k = clave()
    const b = cuerpo()
    const r = await crear(k, b)
    expect(r.status).toBe(201)
    expect(r.replayed).toBe(false)
    const d = r.body.data!
    expect(d).toMatchObject({
      estado: 'APROBADO', referencia_pago: b.referencia_pago, valor: 150000, moneda: 'COP', metodo_pago: 'PSE',
      codigo_respuesta: 'SIM_00', proveedor: 'simulator',
    })
    expect(String(d.identificador_proveedor)).toMatch(/^SIM-[0-9A-F]{16}$/)
    expect(Number(d.duracion_ms)).toBeGreaterThanOrEqual(250)
    expect(await historial(d.id_transaccion)).toEqual(['EN_PROCESO', 'APROBADO'])
    expect(await idem(k)).toMatchObject({ estado: 'COMPLETADA', intentos: 1, codigo_http: 201 })
    expect(await contar(`select count(*) as n from public.pasarela_auditoria where accion = 'pago_creado' and recurso = $1`, [d.id_transaccion])).toBe(1)
  })

  it('1b. una solicitud rechazada se registra como RECHAZADO', async () => {
    const r = await crear(clave(), cuerpo({ simulacion: 'RECHAZADO' }))
    expect(r.status).toBe(201)
    expect(r.body.data).toMatchObject({ estado: 'RECHAZADO', codigo_respuesta: 'SIM_51' })
  })

  it('2. una solicitud repetida devuelve el resultado original sin cobrar de nuevo', async () => {
    const k = clave()
    const b = cuerpo()
    const r1 = await crear(k, b)
    const r2 = await crear(k, b)
    expect(r2.status).toBe(201)
    expect(r2.replayed).toBe(true)
    expect(r2.body).toEqual(r1.body)
    expect(await contar('select count(*) as n from public.pasarela_pagos where referencia_pago = $1', [b.referencia_pago])).toBe(1)
    expect(await historial(r1.body.data!.id_transaccion)).toEqual(['EN_PROCESO', 'APROBADO'])
  })

  it('2b. el orden de las claves del JSON no cambia el resultado (mismo contenido)', async () => {
    const k = clave()
    const b = cuerpo()
    await crear(k, b)
    const alReves = Object.fromEntries(Object.entries(b).reverse())
    const r = await crear(k, { ...alReves, cliente: { telefono: '3001234567', correo: 'CLIENTE.prueba@example.com ', nombre: ' Cliente Prueba' } })
    expect(r.status).toBe(201)
    expect(r.replayed).toBe(true)
  })

  it('3b. la misma referencia con otra clave no crea un segundo pago (referencia única)', async () => {
    const b = cuerpo()
    expect((await crear(clave(), b)).status).toBe(201)
    const k2 = clave()
    const r = await crear(k2, b)
    expect(r.status).toBe(409)
    expect(r.body.error?.code).toBe('REFERENCIA_DUPLICADA')
    expect(await contar('select count(*) as n from public.pasarela_pagos where referencia_pago = $1', [b.referencia_pago])).toBe(1)
    // La clave rechazada no queda reservada: se revierte junto con el pago.
    expect(await idem(k2)).toBeUndefined()
  })

  it('4. la misma clave con otro contenido responde 409 y no cobra', async () => {
    const k = clave()
    const b = cuerpo()
    await crear(k, b)
    const r = await crear(k, { ...b, valor: 999 })
    expect(r.status).toBe(409)
    expect(r.body.error?.code).toBe('IDEMPOTENCY_KEY_CONFLICT')
    expect(await contar('select count(*) as n from public.pasarela_pagos where referencia_pago = $1', [b.referencia_pago])).toBe(1)
  })

  it('5. tras un error temporal se reintenta con la misma clave y la misma transacción', async () => {
    const k = clave()
    const b = cuerpo({ simulacion: 'ERROR_TEMPORAL' })
    const r1 = await crear(k, b)
    expect(r1.status).toBe(503)
    expect(r1.body.error).toMatchObject({ code: 'PROVEEDOR_ERROR_TEMPORAL', retryable: true })
    expect(r1.retry_after).toBe(2)
    expect(await idem(k)).toMatchObject({ estado: 'FALLO_TEMPORAL', intentos: 1 })

    const r2 = await crear(k, b)
    expect(r2.status).toBe(201)
    expect(r2.body.data).toMatchObject({ estado: 'APROBADO', mensaje: 'Pago aprobado (simulado) tras reintento' })
    expect(await idem(k)).toMatchObject({ estado: 'COMPLETADA', intentos: 2 })
    expect(await contar('select count(*) as n from public.pasarela_pagos where referencia_pago = $1', [b.referencia_pago])).toBe(1)
    expect(await contar('select count(*) as n from public.pasarela_transacciones t join public.pasarela_pagos p using (id_pago) where p.referencia_pago = $1', [b.referencia_pago])).toBe(1)
    expect(await historial(r2.body.data!.id_transaccion)).toEqual(['EN_PROCESO', 'ERROR', 'EN_PROCESO', 'APROBADO'])
  })

  it('5c. si el proveedor no responde es reintentable y aprueba en el tercer intento', async () => {
    const k = clave()
    const b = cuerpo({ simulacion: 'TIMEOUT' })
    for (const _ of [1, 2]) {
      const r = await crear(k, b)
      expect(r.status).toBe(504)
      expect(r.body.error?.code).toBe('PROVEEDOR_TIMEOUT')
    }
    const r3 = await crear(k, b)
    expect(r3.status).toBe(201)
    expect(r3.body.data?.estado).toBe('APROBADO')
    expect(await idem(k)).toMatchObject({ intentos: 3 })
  })

  it('5d. con los reintentos agotados queda FALLIDA y ya no se intenta más', async () => {
    const k = clave()
    const b = cuerpo({ simulacion: 'TIMEOUT' })
    expect((await crear(k, b)).status).toBe(504)
    await db.query('update public.pasarela_idempotencia set intentos = 5 where idempotency_key = $1', [k])
    const r = await crear(k, b)
    expect(r.status).toBe(502)
    expect(r.body.error?.code).toBe('REINTENTOS_AGOTADOS')
    expect(await idem(k)).toMatchObject({ estado: 'FALLIDA', codigo_http: 502 })
    const otra = await crear(k, b)
    expect(otra.status).toBe(502)
    expect(otra.replayed).toBe(true)
    const tx = (await db.query<{ id: string }>('select id_transaccion as id from public.pasarela_idempotencia where idempotency_key = $1', [k])).rows[0].id
    expect(await historial(tx)).toEqual(['EN_PROCESO', 'ERROR'])
  })

  it('7. vencida la clave: un resultado final se sigue repitiendo; una falla temporal ya no cobra', async () => {
    const k1 = clave()
    const b1 = cuerpo()
    await crear(k1, b1)
    await db.query(`update public.pasarela_idempotencia set fecha_expiracion = now() - interval '1 hour' where idempotency_key = $1`, [k1])
    expect((await crear(k1, b1)).replayed).toBe(true)

    const k2 = clave()
    const b2 = cuerpo({ simulacion: 'ERROR_TEMPORAL' })
    await crear(k2, b2)
    await db.query(`update public.pasarela_idempotencia set fecha_expiracion = now() - interval '1 hour' where idempotency_key = $1`, [k2])
    const r = await crear(k2, b2)
    expect(r.status).toBe(410)
    expect(r.body.error?.code).toBe('IDEMPOTENCY_KEY_EXPIRADA')
    expect(await idem(k2)).toMatchObject({ estado: 'FALLO_TEMPORAL', intentos: 1 })
  })

  it('7b. una clave EN_PROCESO con bloqueo vigente responde 202; con el bloqueo vencido se retoma sin duplicar', async () => {
    const k = clave()
    const b = cuerpo({ simulacion: 'ERROR_TEMPORAL' })
    await crear(k, b)
    await db.query(`update public.pasarela_idempotencia set estado = 'EN_PROCESO', bloqueado_hasta = now() + interval '1 minute' where idempotency_key = $1`, [k])
    const r = await crear(k, b)
    expect(r.status).toBe(202)
    expect(r.body.data?.estado).toBe('EN_PROCESO')
    await db.query(`update public.pasarela_idempotencia set bloqueado_hasta = now() - interval '1 second' where idempotency_key = $1`, [k])
    const r2 = await crear(k, b)
    expect(r2.status).toBe(201)
    expect(r2.body.data?.estado).toBe('APROBADO')
    expect(await contar('select count(*) as n from public.pasarela_pagos where referencia_pago = $1', [b.referencia_pago])).toBe(1)
  })

  it('8. valida la clave, los datos sensibles y los campos desconocidos', async () => {
    expect((await crear('', cuerpo())).body.error?.code).toBe('IDEMPOTENCY_KEY_REQUERIDA')
    expect((await crear('corta', cuerpo())).body.error?.code).toBe('IDEMPOTENCY_KEY_INVALIDA')
    expect((await crear("x'; drop table x;--", cuerpo())).status).toBe(400)

    const campos = async (b: unknown) => {
      const r = await crear(clave(), b)
      expect(r.status).toBe(422)
      return (r.body.error?.details ?? []).map((e) => e.campo)
    }
    expect(await campos(cuerpo({ numero_tarjeta: '4111111111111111', cvv: '123' }))).toEqual(expect.arrayContaining(['numero_tarjeta', 'cvv']))
    expect(await campos(cuerpo({ cliente: { nombre: 'Ana', correo: 'a@b.co', card_number: '4111' } }))).toContain('cliente.card_number')
    expect(await campos(cuerpo({ extra: 1 }))).toContain('extra')
    expect(await campos(cuerpo({ valor: 0 }))).toContain('valor')
    expect(await campos(cuerpo({ valor: 10.555 }))).toContain('valor')
    expect(await campos(cuerpo({ valor: '1000' }))).toContain('valor')
    expect(await campos(cuerpo({ valor: 100000001 }))).toContain('valor')
    expect(await campos(cuerpo({ moneda: 'USD' }))).toContain('moneda')
    expect(await campos(cuerpo({ metodo_pago: 'EFECTIVO' }))).toContain('metodo_pago')
    expect(await campos(cuerpo({ simulacion: 'MAGIA' }))).toContain('simulacion')
    expect(await campos(cuerpo({ referencia_pago: 'a b' }))).toContain('referencia_pago')
    expect(await campos(cuerpo({ concepto: 'ab' }))).toContain('concepto')
    expect(await campos(cuerpo({ cliente: { nombre: 'Ana', correo: 'sin-arroba' } }))).toContain('cliente.correo')
    expect(await campos(cuerpo({ cliente: { nombre: 'Ana', correo: 'a@b.co', telefono: '12' } }))).toContain('cliente.telefono')
    expect(await campos([1, 2])).toEqual(['body'])
    expect(await contar(`select count(*) as n from public.pasarela_pagos where referencia_pago like 'ORD-T%' and valor = 0`)).toBe(0)
  })

  it('el simulador es determinista y DUPLICADA se aprueba', async () => {
    const r = await crear(clave(), cuerpo({ simulacion: 'DUPLICADA' }))
    expect(r.body.data?.estado).toBe('APROBADO')
    const fila = (await db.query<{ a: string; b: string }>(
      `select (app.pasarela_simular($1::uuid, 'APROBADO', 1)) ->> 'identificador_proveedor' as a,
              (app.pasarela_simular($1::uuid, 'APROBADO', 1)) ->> 'identificador_proveedor' as b`, [r.body.data!.id_transaccion],
    )).rows[0]
    expect(fila.a).toBe(fila.b)
    expect(fila.a).toBe(r.body.data!.identificador_proveedor)
  })
})

describe('Pasarela: panel de gerencia', () => {
  let pendiente: string
  let aprobado: string

  beforeAll(async () => {
    pendiente = (await crear(clave(), cuerpo({ simulacion: 'PENDIENTE', metodo_pago: 'TARJETA_CREDITO' }))).body.data!.id_transaccion
    aprobado = (await crear(clave(), cuerpo({ metodo_pago: 'TARJETA_DEBITO' }))).body.data!.id_transaccion
  })

  it('solo gerencia y el dueño con MFA ven y operan la pasarela', async () => {
    const llamadas = [
      `select public.pasarela_panel_resumen('{}')`,
      `select public.pasarela_panel_listar('{}', 1, 20)`,
      `select public.pasarela_panel_exportar('{}')`,
      `select public.pasarela_panel_detalle('${aprobado}')`,
      `select public.pasarela_panel_cancelar('${aprobado}')`,
      `select public.pasarela_panel_confirmar('${aprobado}', 'APROBADO')`,
    ]
    const sinMfa: Actor = { rol: 'authenticated', uid: USUARIOS.gerencia, aal: 'aal1' }
    for (const sql of llamadas) {
      for (const a of [asesorA, bodega, coordinadora, sinMfa]) expect((await como(db, a, sql)).error).toMatch(/no_autorizado/)
      expect((await como(db, anon, sql)).error).toMatch(/permission denied/)
    }
    for (const a of [gerencia, dueno]) {
      expect((await como(db, a, llamadas[0])).error).toBeNull()
      expect((await como(db, a, llamadas[3])).error).toBeNull()
    }
  })

  it('el navegador no lee las tablas ni las vistas, ni crea pagos', async () => {
    for (const tabla of ['pasarela_pagos', 'pasarela_clientes', 'pasarela_historial', 'pasarela_idempotencia', 'pasarela_analitica_pagos', 'pasarela_kpis_generales']) {
      for (const a of [anon, gerencia]) expect((await como(db, a, `select * from public.${tabla}`)).error).toMatch(/permission denied/)
    }
    for (const a of [anon, gerencia]) {
      expect((await como(db, a, `select public.pasarela_crear_pago('clave-navegador-1', '{}')`)).error).toMatch(/permission denied/)
    }
  })

  it('el historial y la auditoría son de solo inserción', async () => {
    expect((await como(db, servicio, 'update public.pasarela_historial set descripcion = $1', ['x'])).error).toMatch(/permission denied/)
    expect((await como(db, servicio, 'delete from public.pasarela_auditoria')).error).toMatch(/permission denied/)
    await expect(db.query('update public.pasarela_historial set descripcion = $1', ['x'])).rejects.toThrow(/tabla_append_only/)
    await expect(db.query('delete from public.pasarela_auditoria')).rejects.toThrow(/tabla_append_only/)
  })

  it('el detalle trae historial, intentos y deja rastro en la auditoría', async () => {
    const r = await como<{ d: Record<string, unknown> & { historial: unknown[]; idempotencia: { intentos: number } } }>(
      db, gerencia, 'select public.pasarela_panel_detalle($1::uuid) as d', [pendiente],
    )
    expect(r.error).toBeNull()
    const d = r.rows[0].d
    expect(d).toMatchObject({ estado: 'PENDIENTE', metodo_pago: 'TARJETA_CREDITO', pedido: null })
    expect(d.historial).toHaveLength(2)
    expect(d.idempotencia.intentos).toBe(1)
    expect(await contar(`select count(*) as n from public.pasarela_auditoria where accion = 'pago_consultado' and recurso = $1 and rol = 'gerencia'`, [pendiente])).toBe(1)
    expect((await como(db, gerencia, `select public.pasarela_panel_detalle('00000000-0000-4000-8000-000000000999')`)).error).toMatch(/no_encontrado/)
  })

  it('cancela solo pagos pendientes; repetir la cancelación no falla; un aprobado no se cancela', async () => {
    const otro = (await crear(clave(), cuerpo({ simulacion: 'PENDIENTE' }))).body.data!.id_transaccion
    const c1 = await como<{ d: { estado: string } }>(db, gerencia, 'select public.pasarela_panel_cancelar($1::uuid) as d', [otro])
    expect(c1.rows[0].d.estado).toBe('CANCELADO')
    expect((await como(db, gerencia, 'select public.pasarela_panel_cancelar($1::uuid)', [otro])).error).toBeNull()
    expect((await como(db, gerencia, 'select public.pasarela_panel_cancelar($1::uuid)', [aprobado])).error).toMatch(/cancelacion_no_permitida/)
    expect(await historial(otro)).toEqual(['EN_PROCESO', 'PENDIENTE', 'CANCELADO'])
    expect((await como(db, gerencia, `select public.pasarela_panel_confirmar($1::uuid, 'APROBADO')`, [otro])).error).toMatch(/transicion_invalida/)
  })

  it('la confirmación simulada aprueba o rechaza un pendiente y es idempotente', async () => {
    const otro = (await crear(clave(), cuerpo({ simulacion: 'PENDIENTE' }))).body.data!.id_transaccion
    expect((await como(db, dueno, `select public.pasarela_panel_confirmar($1::uuid, 'MAGIA')`, [otro])).error).toMatch(/datos_invalidos/)
    const r = await como<{ d: { estado: string; codigo_respuesta: string } }>(db, dueno, `select public.pasarela_panel_confirmar($1::uuid, 'RECHAZADO') as d`, [otro])
    expect(r.rows[0].d).toMatchObject({ estado: 'RECHAZADO', codigo_respuesta: 'SIM_51' })
    expect((await como(db, dueno, `select public.pasarela_panel_confirmar($1::uuid, 'RECHAZADO')`, [otro])).error).toBeNull()
    expect((await como(db, dueno, `select public.pasarela_panel_confirmar($1::uuid, 'APROBADO')`, [otro])).error).toMatch(/transicion_invalida/)
    expect(await historial(otro)).toEqual(['EN_PROCESO', 'PENDIENTE', 'RECHAZADO'])
  })

  it('los indicadores salen de las transacciones registradas', async () => {
    const r = await como<{ r: Record<string, number> & { por_metodo_pago: { metodo_pago: string; total: number }[]; serie: { total: number }[] } }>(
      db, gerencia, `select public.pasarela_panel_resumen('{}') as r`,
    )
    const k = r.rows[0].r
    const base = (await db.query<Record<string, string>>(`select count(*) as total,
        count(*) filter (where estado_pago = 'APROBADO') as aprobados,
        count(*) filter (where estado_pago = 'RECHAZADO') as rechazados,
        count(*) filter (where estado_pago = 'PENDIENTE') as pendientes,
        coalesce(sum(valor) filter (where estado_pago = 'APROBADO'), 0) as valor
      from public.pasarela_pagos`)).rows[0]
    expect(k.total_transacciones).toBe(Number(base.total))
    expect(k.aprobados).toBe(Number(base.aprobados))
    expect(k.rechazados).toBe(Number(base.rechazados))
    expect(k.pendientes).toBe(Number(base.pendientes))
    expect(Number(k.valor_total_procesado)).toBe(Number(base.valor))
    expect(Number(k.tasa_aprobacion_pct)).toBeCloseTo((100 * Number(base.aprobados)) / Number(base.total), 1)
    expect(k.por_metodo_pago.reduce((s, m) => s + m.total, 0)).toBe(Number(base.total))
    expect(k.serie.reduce((s, p) => s + p.total, 0)).toBe(Number(base.total))
    expect(Number(k.tiempo_promedio_procesamiento_ms)).toBeGreaterThan(0)

    const tarjeta = await como<{ r: { total_transacciones: number } }>(db, gerencia, `select public.pasarela_panel_resumen('{"metodo_pago":"TARJETA_DEBITO"}') as r`)
    expect(tarjeta.rows[0].r.total_transacciones).toBe(1)
    expect((await como(db, gerencia, `select public.pasarela_panel_resumen('{"granularidad":"anio"}')`)).error).toMatch(/datos_invalidos/)
  })

  it('el listado pagina y filtra; un filtro con SQL o comodines no altera la consulta', async () => {
    const lista = async (f: Record<string, unknown>, pagina = 1, limite = 20) => {
      const r = await como<{ r: { items: { referencia_pago: string; estado: string }[]; total: number; paginas: number } }>(
        db, gerencia, 'select public.pasarela_panel_listar($1::jsonb, $2, $3) as r', [JSON.stringify(f), pagina, limite],
      )
      expect(r.error).toBeNull()
      return r.rows[0].r
    }
    const todos = await lista({})
    expect(todos.total).toBe(await contar('select count(*) as n from public.pasarela_pagos'))
    const p1 = await lista({}, 1, 2)
    const p2 = await lista({}, 2, 2)
    expect(p1.items).toHaveLength(2)
    expect(p1.paginas).toBe(Math.ceil(todos.total / 2))
    expect(p1.items.map((i) => i.referencia_pago)).not.toContain(p2.items[0].referencia_pago)
    expect((await lista({ estado: 'PENDIENTE' })).items.every((i) => i.estado === 'PENDIENTE')).toBe(true)
    expect((await lista({ referencia: "' or 1=1 --" })).total).toBe(0)
    expect((await lista({ referencia: '%' })).total).toBe(0)
    expect((await lista({ referencia: 'ORD_T' })).total).toBe(0)
    expect((await lista({ referencia: 'ord-t1' })).total).toBeGreaterThan(0)
    const hoy = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Bogota' })
    expect((await lista({ desde: hoy, hasta: hoy })).total).toBe(todos.total)
    expect((await lista({ hasta: '2020-01-01' })).total).toBe(0)
    expect((await lista({}, 1, 1000)).items.length).toBeLessThanOrEqual(100)
    for (const malo of [{ estado: 'X' }, { metodo_pago: 'EFECTIVO' }, { desde: '07/12/2026' }, { referencia: 'x'.repeat(65) }]) {
      expect((await como(db, gerencia, `select public.pasarela_panel_listar($1::jsonb)`, [JSON.stringify(malo)])).error).toMatch(/datos_invalidos/)
    }
  })

  it('la exportación no lleva nombre, correo ni teléfono y queda auditada', async () => {
    const antes = await contar(`select count(*) as n from public.pasarela_auditoria where accion = 'exportacion_csv'`)
    const r = await como<{ r: Record<string, unknown>[] }>(db, gerencia, `select public.pasarela_panel_exportar('{}') as r`)
    expect(r.error).toBeNull()
    const filas = r.rows[0].r
    expect(filas.length).toBe(await contar('select count(*) as n from public.pasarela_pagos'))
    const texto = JSON.stringify(filas)
    expect(texto).not.toMatch(/cliente\.prueba@example\.com|Cliente Prueba|3001234567/)
    expect(Object.keys(filas[0])).not.toEqual(expect.arrayContaining(['nombre']))
    expect(await contar(`select count(*) as n from public.pasarela_auditoria where accion = 'exportacion_csv'`)).toBe(antes + 1)
  })
})

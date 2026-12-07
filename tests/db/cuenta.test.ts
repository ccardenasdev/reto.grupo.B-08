import type { PGlite } from '@electric-sql/pglite'
import { randomUUID } from 'node:crypto'
import { beforeAll, describe, expect, it } from 'vitest'
import { anon, asesorA, como, crearBase, type Actor } from './harness'

let db: PGlite

const DATOS = {
  nombre: 'Taller El Pistón', telefono: '300 123 4567', tipo: 'taller',
  autoriza_datos: true, autoriza_marketing: false, version_aviso: 'v1-2026-11',
}

/** Crea un cliente registrado y devuelve su identidad con contraseña sola (aal1). */
async function nuevoCliente(): Promise<{ uid: string; aal1: Actor; aal2: Actor }> {
  const uid = randomUUID()
  await db.query('insert into auth.users (id, email) values ($1, $2)', [uid, `${uid}@prueba.local`])
  const aal1: Actor = { rol: 'authenticated', uid, aal: 'aal1' }
  const r = await como(db, aal1, 'select public.cliente_registrar($1::jsonb)', [JSON.stringify(DATOS)])
  expect(r.error).toBeNull()
  return { uid, aal1, aal2: { rol: 'authenticated', uid, aal: 'aal2' } }
}

const perfil = async (a: Actor) => como<{ r: Record<string, unknown> | null }>(db, a, 'select public.cliente_perfil() as r')
const actualizar = async (a: Actor, p: unknown) =>
  como<{ r: Record<string, unknown> }>(db, a, 'select public.cliente_actualizar_perfil($1::jsonb) as r', [JSON.stringify(p)])

beforeAll(async () => {
  db = await crearBase()
})

describe('Mi cuenta: datos del cliente', () => {
  it('el perfil incluye los datos de la cuenta y del consentimiento', async () => {
    const c = await nuevoCliente()
    const r = await perfil(c.aal1)
    expect(r.error).toBeNull()
    expect(r.rows[0].r).toMatchObject({
      nombre: 'Taller El Pistón', telefono: '3001234567', tipo: 'taller',
      bienvenida_usada: false, autoriza_marketing: false, version_aviso: 'v1-2026-11',
    })
    expect(r.rows[0].r?.creado_at).toBeTruthy()
    expect(r.rows[0].r?.autoriza_datos_at).toBeTruthy()
  })

  it('el cliente corrige sus datos y solo cambia lo que envía', async () => {
    const c = await nuevoCliente()
    const r = await actualizar(c.aal1, { nombre: '  Ana Gómez ', telefono: '(310) 555-0101', tipo: 'particular', autoriza_marketing: true })
    expect(r.error).toBeNull()
    expect(r.rows[0].r).toMatchObject({ nombre: 'Ana Gómez', telefono: '3105550101', tipo: 'particular', autoriza_marketing: true })

    const parcial = await actualizar(c.aal1, { autoriza_marketing: false })
    expect(parcial.rows[0].r).toMatchObject({ nombre: 'Ana Gómez', tipo: 'particular', autoriza_marketing: false })
  })

  it.each([
    ['nombre muy corto', { nombre: 'A' }],
    ['teléfono con letras', { telefono: '300-ABC-1234' }],
    ['teléfono muy corto', { telefono: '12345' }],
    ['tipo desconocido', { tipo: 'mayorista' }],
    ['promociones que no son sí o no', { autoriza_marketing: 'si' }],
    ['campo que no se puede cambiar', { bienvenida_usada: false }],
    ['correo (se cambia por Auth)', { email: 'otro@prueba.local' }],
  ])('rechaza %s', async (_, p) => {
    const c = await nuevoCliente()
    expect((await actualizar(c.aal1, p)).error).toMatch(/datos_invalidos/)
    expect((await perfil(c.aal1)).rows[0].r).toMatchObject({ nombre: 'Taller El Pistón', tipo: 'taller' })
  })

  it('nadie más puede cambiar el perfil', async () => {
    expect((await actualizar(anon, { nombre: 'Intruso' })).error).toMatch(/permission denied/)
    expect((await actualizar(asesorA, { nombre: 'Intruso' })).error).toMatch(/no_autorizado/)
    const sinPerfil: Actor = { rol: 'authenticated', uid: randomUUID(), aal: 'aal1' }
    expect((await actualizar(sinPerfil, { nombre: 'Intruso' })).error).toMatch(/no_autorizado/)
  })
})

describe('Mi cuenta: verificación en dos pasos', () => {
  it('con MFA activo, la contraseña sola ya no abre los datos ni los pedidos', async () => {
    const c = await nuevoCliente()
    await db.query(`insert into auth.mfa_factors (user_id, status) values ($1, 'verified')`, [c.uid])

    expect((await perfil(c.aal1)).error).toMatch(/mfa_requerido/)
    expect((await como(db, c.aal1, 'select public.cliente_mis_pedidos()')).error).toMatch(/mfa_requerido/)
    expect((await actualizar(c.aal1, { nombre: 'Intruso' })).error).toMatch(/mfa_requerido/)
    const tabla = await como(db, c.aal1, 'select nombre from public.clientes')
    expect(tabla.error).toBeNull()
    expect(tabla.rows).toHaveLength(0)

    expect((await perfil(c.aal2)).rows[0].r).toMatchObject({ nombre: 'Taller El Pistón' })
    expect((await como(db, c.aal2, 'select public.cliente_mis_pedidos() as r')).error).toBeNull()
    expect((await actualizar(c.aal2, { nombre: 'Taller Nuevo' })).rows[0].r).toMatchObject({ nombre: 'Taller Nuevo' })
    expect((await como(db, c.aal2, 'select nombre from public.clientes')).rows).toEqual([{ nombre: 'Taller Nuevo' }])
  })

  it('un factor sin verificar no cambia nada', async () => {
    const c = await nuevoCliente()
    await db.query(`insert into auth.mfa_factors (user_id, status) values ($1, 'unverified')`, [c.uid])
    expect((await perfil(c.aal1)).rows[0].r).toMatchObject({ nombre: 'Taller El Pistón' })
  })

  it('el MFA de un cliente no afecta a otro', async () => {
    const a = await nuevoCliente()
    const b = await nuevoCliente()
    await db.query(`insert into auth.mfa_factors (user_id, status) values ($1, 'verified')`, [a.uid])
    expect((await perfil(b.aal1)).error).toBeNull()
    expect((await como(db, b.aal1, 'select user_id from public.clientes')).rows).toEqual([{ user_id: b.uid }])
  })

  it('el navegador anónimo no llega a la función de control', async () => {
    expect((await como(db, anon, 'select app.cliente_sesion_valida()')).error).toMatch(/permission denied/)
  })
})

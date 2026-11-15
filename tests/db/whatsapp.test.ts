import type { PGlite } from '@electric-sql/pglite'
import { beforeAll, describe, expect, it } from 'vitest'
import {
  anon, asesorA, asesorB, bodega, como, coordinadora, crearBase, crearSolicitud, dueno, gerencia, USUARIOS,
} from './harness'

let db: PGlite
type Datos = { telefono: string; items: { sku: string; alcanza: boolean }[] }

const consultar = (a: Parameters<typeof como>[1], id: string) =>
  como<{ r: Datos }>(db, a, 'select public.panel_whatsapp($1) as r', [id])

beforeAll(async () => {
  db = await crearBase()
})

describe('WhatsApp desde el panel', () => {
  it('el asesor asignado obtiene el teléfono', async () => {
    const s = await crearSolicitud(db, { telefono: '3000006060' })
    await como(db, asesorA, 'select public.panel_tomar($1)', [s.id])
    const r = await consultar(asesorA, s.id)
    expect(r.error).toBeNull()
    expect(r.rows[0].r.telefono).toBe('3000006060')
  })

  it('el dueño también', async () => {
    const s = await crearSolicitud(db, { telefono: '3000006061' })
    expect((await consultar(dueno, s.id)).rows[0].r.telefono).toBe('3000006061')
  })

  it('un asesor sin asignar u otro asesor no', async () => {
    const s = await crearSolicitud(db)
    expect((await consultar(asesorA, s.id)).error).toMatch(/no_autorizado/)
    await como(db, asesorA, 'select public.panel_tomar($1)', [s.id])
    expect((await consultar(asesorB, s.id)).error).toMatch(/no_autorizado/)
  })

  it.each([['bodega', bodega], ['coordinadora', coordinadora], ['gerencia', gerencia]])('%s no', async (_n, a) => {
    const s = await crearSolicitud(db)
    expect((await consultar(a, s.id)).error).toMatch(/no_autorizado/)
  })

  it('el anónimo no puede llamarla', async () => {
    const s = await crearSolicitud(db)
    expect((await consultar(anon, s.id)).error).toMatch(/permission denied/)
  })

  it('un ID inexistente da el mismo error', async () => {
    expect((await consultar(dueno, '11111111-1111-4111-8111-111111111111')).error).toMatch(/no_autorizado/)
  })

  it('cada consulta del teléfono queda en la auditoría, sin el número', async () => {
    const s = await crearSolicitud(db, { telefono: '3000006062' })
    await consultar(dueno, s.id)
    const r = await como<Record<string, unknown>>(
      db, coordinadora, `select * from public.audit_log where accion = 'VER_TELEFONO' and registro_id = $1`, [s.id],
    )
    expect(r.rows).toHaveLength(1)
    expect(r.rows[0].actor).toBe(USUARIOS.dueno)
    expect(JSON.stringify(r.rows)).not.toContain('3000006062')
  })

  it('indica si alcanza el stock sin revelar unidades', async () => {
    const s = await crearSolicitud(db, { items: [{ sku: 'EL-402', cantidad: 5 }, { sku: 'FI-602', cantidad: 15 }] })
    const r = await consultar(dueno, s.id)
    const items = Object.fromEntries(r.rows[0].r.items.map((i) => [i.sku, i]))
    expect(items['EL-402'].alcanza).toBe(true)
    expect(items['FI-602'].alcanza).toBe(false)
    expect(Object.keys(items['EL-402']).sort()).toEqual(['alcanza', 'cantidad', 'producto', 'sku'])
  })
})

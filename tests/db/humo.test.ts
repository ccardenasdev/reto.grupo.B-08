import { describe, expect, it } from 'vitest'
import { anon, como, crearBase } from './harness'

describe('migraciones', () => {
  it('se aplican completas y publican los 12 productos', async () => {
    const db = await crearBase()
    const r = await como<{ sku: string; disponibilidad: string }>(
      db,
      anon,
      'select sku, disponibilidad from public.catalogo_publico order by sku',
    )
    expect(r.error).toBeNull()
    expect(r.rows).toHaveLength(12)
    const mapa = Object.fromEntries(r.rows.map((x) => [x.sku, x.disponibilidad]))
    expect(mapa['FR-101']).toBe('Pocas unidades')
    expect(mapa['MO-201']).toBe('Pocas unidades')
    expect(mapa['EL-401']).toBe('Pocas unidades')
    expect(mapa['FI-601']).toBe('Pocas unidades')
    expect(mapa['FR-102']).toBe('Disponible')
  })
})

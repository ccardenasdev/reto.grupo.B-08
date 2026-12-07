import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { crearBase } from './harness'

const MIGRACIONES = join(process.cwd(), 'supabase', 'migrations')
const archivos = readdirSync(MIGRACIONES).filter((a) => a.endsWith('.sql'))

describe('Migraciones', () => {
  it('cada versión aparece una sola vez (si se repite, supabase db push falla)', () => {
    const porVersion = new Map<string, string[]>()
    for (const archivo of archivos) {
      const version = archivo.split('_')[0]
      porVersion.set(version, [...(porVersion.get(version) ?? []), archivo])
    }
    const repetidas = [...porVersion.values()].filter((lista) => lista.length > 1)
    expect(repetidas).toEqual([])
  })

  it('todas empiezan con una versión de 14 dígitos', () => {
    expect(archivos.filter((a) => !/^\d{14}_[a-z0-9_]+\.sql$/.test(a))).toEqual([])
  })

  it('el rol pasarela se puede volver a crear sin error, como en producción donde ya existe', async () => {
    const db = await crearBase()
    await db.exec(readFileSync(join(MIGRACIONES, '20261206150001_rol_pasarela.sql'), 'utf8'))
    const r = await db.query<{ login: boolean; dueno: string; publico: boolean }>(`
      select (select rolcanlogin from pg_roles where rolname = 'pasarela') as login,
             (select pg_get_userbyid(nspowner) from pg_namespace where nspname = 'pasarela') as dueno,
             has_schema_privilege('public', 'pasarela', 'usage') as publico`)
    expect(r.rows[0]).toEqual({ login: true, dueno: 'pasarela', publico: false })
  })
})

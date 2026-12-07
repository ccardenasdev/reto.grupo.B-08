import { PGlite } from '@electric-sql/pglite'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

const MIGRACIONES = join(process.cwd(), 'supabase', 'migrations')

// Postgres real en WASM con los roles y el esquema auth que aporta Supabase.
// No sustituye a las pruebas contra el proyecto real (tests/e2e).
const PREPARACION = `
  create role anon nologin;
  create role authenticated nologin;
  create role service_role nologin bypassrls;
  create schema auth;
  grant usage on schema auth to anon, authenticated, service_role;
  create table auth.users (id uuid primary key, email text);
  create table auth.mfa_factors (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null references auth.users (id) on delete cascade,
    status text not null default 'unverified'
  );
  create function auth.jwt() returns jsonb language sql stable as
    $$ select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
  create function auth.uid() returns uuid language sql stable as
    $$ select nullif(auth.jwt() ->> 'sub', '')::uuid $$;
`

export const USUARIOS = {
  asesorA: '00000000-0000-4000-8000-00000000000a',
  asesorB: '00000000-0000-4000-8000-00000000000b',
  bodega: '00000000-0000-4000-8000-00000000000c',
  coordinadora: '00000000-0000-4000-8000-00000000000d',
  gerencia: '00000000-0000-4000-8000-00000000000e',
  dueno: '00000000-0000-4000-8000-00000000000f',
} as const

export type Actor =
  | { rol: 'anon' }
  | { rol: 'service_role' }
  | { rol: 'authenticated'; uid: string; aal?: 'aal1' | 'aal2' }

export type Resultado<T = Record<string, unknown>> = { rows: T[]; error: string | null }

export async function crearBase() {
  const db = new PGlite()
  await db.exec(PREPARACION)
  for (const archivo of readdirSync(MIGRACIONES).sort()) {
    await db.exec(readFileSync(join(MIGRACIONES, archivo), 'utf8'))
  }
  await db.exec(`
    insert into auth.users (id) values
      ('${USUARIOS.asesorA}'), ('${USUARIOS.asesorB}'), ('${USUARIOS.bodega}'),
      ('${USUARIOS.coordinadora}'), ('${USUARIOS.gerencia}'), ('${USUARIOS.dueno}');
    insert into public.user_roles (user_id, rol, nombre_visible) values
      ('${USUARIOS.asesorA}', 'asesor', 'Asesor A'),
      ('${USUARIOS.asesorB}', 'asesor', 'Asesor B'),
      ('${USUARIOS.bodega}', 'bodega', 'Bodega'),
      ('${USUARIOS.coordinadora}', 'coordinadora', 'Coordinadora'),
      ('${USUARIOS.gerencia}', 'gerencia', 'Gerencia'),
      ('${USUARIOS.dueno}', 'dueno', 'Dueño');
  `)
  return db
}

/** Ejecuta una consulta parametrizada con la identidad indicada, como lo haría PostgREST. */
export async function como<T = Record<string, unknown>>(
  db: PGlite,
  actor: Actor,
  sql: string,
  params: unknown[] = [],
): Promise<Resultado<T>> {
  const claims =
    actor.rol === 'authenticated'
      ? JSON.stringify({ sub: actor.uid, role: 'authenticated', aal: actor.aal ?? 'aal2' })
      : JSON.stringify({ role: actor.rol })
  await db.exec('begin')
  try {
    await db.query(`select set_config('request.jwt.claims', $1, true)`, [claims])
    await db.exec(`set local role ${actor.rol}`)
    const r = await db.query<T>(sql, params)
    await db.exec('commit')
    return { rows: r.rows, error: null }
  } catch (e) {
    await db.exec('rollback')
    return { rows: [], error: (e as Error).message }
  }
}

export const asesorA: Actor = { rol: 'authenticated', uid: USUARIOS.asesorA }
export const asesorB: Actor = { rol: 'authenticated', uid: USUARIOS.asesorB }
export const bodega: Actor = { rol: 'authenticated', uid: USUARIOS.bodega }
export const coordinadora: Actor = { rol: 'authenticated', uid: USUARIOS.coordinadora }
export const gerencia: Actor = { rol: 'authenticated', uid: USUARIOS.gerencia }
export const dueno: Actor = { rol: 'authenticated', uid: USUARIOS.dueno }
export const anon: Actor = { rol: 'anon' }
export const servicio: Actor = { rol: 'service_role' }

export function solicitudBase(extra: Record<string, unknown> = {}) {
  return {
    nombre: '[TEST] Cliente Prueba',
    telefono: '3000001234',
    vehiculo: 'Chevrolet Sail 2016',
    tipo_cliente: 'particular',
    autoriza_datos: true,
    autoriza_marketing: false,
    version_aviso: 'v1-2026-11',
    metodo_pago: 'contra_entrega',
    items: [{ sku: 'FI-602', cantidad: 2 }],
    ...extra,
  }
}

/** Crea una solicitud por la misma función que usa la Edge Function. */
export async function crearSolicitud(db: PGlite, extra: Record<string, unknown> = {}) {
  const r = await como<{ r: { id: string; codigo: string; total_cop: number } }>(
    db,
    servicio,
    'select public.crear_solicitud_publica($1::jsonb) as r',
    [JSON.stringify(solicitudBase(extra))],
  )
  if (r.error) throw new Error(r.error)
  return r.rows[0].r
}

// Demo local sin cuentas ni claves: npm run demo
// Corre las migraciones y funciones reales sobre un Postgres en memoria. Solo el inicio de sesión
// es simulado y se salta el MFA. Nada de este archivo llega al despliegue: los datos se borran al cerrar.
import { spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { existsSync } from 'node:fs'
import http from 'node:http'
import { manejarSeguimiento } from '../supabase/functions/_shared/consultar-seguimiento.ts'
import { manejarCrearSolicitud } from '../supabase/functions/_shared/crear-solicitud.ts'
import { manejarMake } from '../supabase/functions/_shared/negocio-make.ts'
import { manejarPago } from '../supabase/functions/_shared/pagar.ts'
import { como, crearBase, USUARIOS } from '../tests/db/harness.ts'

const PUERTO_API = 54399
const PUERTO_WEB = 5173
const ORIGEN = `http://localhost:${PUERTO_WEB}`

const CUENTAS = {
  'dueno@demo.local': { id: USUARIOS.dueno, clave: 'demo', aal: 'aal2' },
  'asesor@demo.local': { id: USUARIOS.asesorA, clave: 'demo', aal: 'aal2' },
  'asesor2@demo.local': { id: USUARIOS.asesorB, clave: 'demo', aal: 'aal2' },
  'bodega@demo.local': { id: USUARIOS.bodega, clave: 'demo', aal: 'aal2' },
  'coordinadora@demo.local': { id: USUARIOS.coordinadora, clave: 'demo', aal: 'aal2' },
  'gerencia@demo.local': { id: USUARIOS.gerencia, clave: 'demo', aal: 'aal2' },
}

// La pasarela Carsystem Pay corre aparte (npm start en su carpeta). Su clave de API va en .env.local
// sin prefijo VITE_, así que nunca llega al navegador.
if (existsSync('.env.local')) process.loadEnvFile('.env.local')
const PASARELA = { url: process.env.PASARELA_URL || 'http://localhost:3000', apiKey: process.env.PASARELA_API_KEY ?? '' }

const db = await crearBase()

const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url')
const usuarioDe = (email, id) => ({
  id, email, aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: {},
  created_at: '2026-11-08T00:00:00Z', factors: [],
})
function sesion(email) {
  const { id, aal } = CUENTAS[email]
  const ahora = Math.floor(Date.now() / 1000)
  const pago = { sub: id, email, role: 'authenticated', aal, amr: [{ method: 'password', timestamp: ahora }], iat: ahora, exp: ahora + 86400 }
  return {
    access_token: `${b64({ alg: 'none', typ: 'JWT' })}.${b64(pago)}.ZGVtbw`,
    token_type: 'bearer', expires_in: 86400, expires_at: ahora + 86400,
    refresh_token: `demo:${email}`, user: usuarioDe(email, id),
  }
}

const leerToken = (t) => {
  const partes = (t ?? '').split('.')
  return partes.length === 3 ? JSON.parse(Buffer.from(partes[1], 'base64url').toString()) : null
}

function actorDe(req) {
  const p = leerToken((req.headers.authorization ?? '').replace('Bearer ', ''))
  return p ? { rol: 'authenticated', uid: p.sub, aal: p.aal } : { rol: 'anon' }
}

const TIPOS = {
  p: 'jsonb', p_id: 'uuid', p_asesor: 'uuid', p_descuento: 'uuid', p_item: 'uuid',
  p_estado: 'public.estado_solicitud', p_canal: 'public.canal_solicitud', p_tipo: 'public.tipo_movimiento',
  p_motivo: 'text', p_sku: 'text', p_porcentaje: 'numeric', p_cantidad: 'integer',
  p_aprobar: 'boolean', p_disponible: 'boolean', p_activo: 'boolean',
  p_version: 'text', p_dataset: 'text', p_filas: 'jsonb', p_excluidas: 'text[]', p_accion: 'text',
  p_roas_simulado: 'numeric', p_eventos: 'jsonb',
}

// Un arreglo JSON se pasa a text[] como literal de Postgres: {"a","b"}.
const literalArreglo = (a) => `{${a.map((x) => `"${String(x).replace(/["\\]/g, '\\$&')}"`).join(',')}}`

async function llamarRpc(actor, nombre, args) {
  if (!/^[a-z_]+$/.test(nombre) || Object.keys(args).some((k) => !TIPOS[k])) return { error: 'datos_invalidos', rows: [] }
  const claves = Object.keys(args)
  const lista = claves.map((k, i) => `${k} => $${i + 1}::${TIPOS[k]}`).join(', ')
  const valores = claves.map((k) => {
    const v = args[k]
    if (TIPOS[k] === 'text[]' && Array.isArray(v)) return literalArreglo(v)
    return typeof v === 'object' && v !== null ? JSON.stringify(v) : v
  })
  return como(db, actor, `select public.${nombre}(${lista}) as r`, valores)
}

const FIRMAS = {
  consumir_limite: 'select public.consumir_limite($1, $2, $3) as r',
  crear_solicitud_publica: 'select public.crear_solicitud_publica($1::jsonb, $2::uuid) as r',
  consultar_seguimiento: 'select public.consultar_seguimiento($1, $2, $3) as r',
  pasarela_preparar_pago: 'select public.pasarela_preparar_pago($1) as r',
  pasarela_registrar_pago: 'select public.pasarela_registrar_pago($1, $2, $3::uuid, $4) as r',
}
const deps = {
  salt: 'solo-demo-local',
  origenes: [ORIGEN],
  pasarela: PASARELA,
  obtenerUsuario: async (t) => leerToken(t)?.sub ?? null,
  rpc: async (nombre, args) => {
    const valores = Object.values(args).map((v) => (typeof v === 'object' && v !== null ? JSON.stringify(v) : v))
    const r = await como(db, { rol: 'service_role' }, FIRMAS[nombre], valores)
    return r.error ? { data: null, error: { message: r.error } } : { data: r.rows[0].r, error: null }
  },
}

// Make: sin MAKE_WEBHOOK_URL en .env.local los avisos van al receptor local, como en producción sin la URL.
const comoResultado = (r) => (r.error ? { data: null, error: { message: r.error } } : { data: r.rows[0].r, error: null })
const depsMake = {
  rpcComoUsuario: async (token, nombre, args) => {
    const p = leerToken(token)
    return comoResultado(await llamarRpc(p ? { rol: 'authenticated', uid: p.sub, aal: p.aal } : { rol: 'anon' }, nombre, args))
  },
  rpcServicio: async (nombre, args) => comoResultado(await llamarRpc({ rol: 'service_role' }, nombre, args)),
  origenes: [ORIGEN],
  webhookUrl: process.env.MAKE_WEBHOOK_URL ?? '',
}

const MANEJADORES = {
  'crear-solicitud': (p) => manejarCrearSolicitud(p, deps),
  'consultar-seguimiento': (p) => manejarSeguimiento(p, deps),
  pagar: (p) => manejarPago(p, deps),
  'negocio-make': (p) => manejarMake(p, depsMake),
}

const leer = (req) =>
  new Promise((ok) => {
    let t = ''
    req.on('data', (c) => (t += c))
    req.on('end', () => ok(t))
  })

async function atender(req, res, cuerpo) {
  const url = new URL(req.url, 'http://x')
  const enviar = (estado, datos) => {
    res.writeHead(estado, { 'Content-Type': 'application/json' })
    res.end(datos === undefined ? '' : JSON.stringify(datos))
  }

  if (url.pathname.startsWith('/functions/v1/')) {
    const manejador = MANEJADORES[url.pathname.split('/').pop()]
    if (!manejador) return enviar(404, { message: 'no disponible' })
    const peticion = new Request(`http://local${url.pathname}`, {
      method: req.method,
      headers: {
        'content-type': 'application/json', origin: ORIGEN, 'cf-connecting-ip': '127.0.0.1',
        ...(req.headers.authorization ? { authorization: req.headers.authorization } : {}),
      },
      body: cuerpo,
    })
    const r = await manejador(peticion)
    return enviar(r.status, await r.json())
  }

  if (url.pathname === '/auth/v1/signup') {
    const d = JSON.parse(cuerpo || '{}')
    if (!d.email || CUENTAS[d.email]) return enviar(422, { error_code: 'user_already_exists', msg: 'Ya existe' })
    const id = randomUUID()
    await db.query('insert into auth.users (id, email) values ($1, $2)', [id, d.email])
    CUENTAS[d.email] = { id, clave: d.password, aal: 'aal1' }
    return enviar(200, sesion(d.email))
  }
  if (url.pathname === '/auth/v1/token') {
    const d = JSON.parse(cuerpo || '{}')
    const tipo = url.searchParams.get('grant_type')
    const email = tipo === 'refresh_token' ? d.refresh_token?.replace('demo:', '') : d.email
    const cuenta = CUENTAS[email]
    if (!cuenta || (tipo === 'password' && d.password !== cuenta.clave)) {
      return enviar(400, { error_code: 'invalid_credentials', msg: 'Invalid login credentials' })
    }
    return enviar(200, sesion(email))
  }
  if (url.pathname === '/auth/v1/user') {
    const a = actorDe(req)
    const email = Object.keys(CUENTAS).find((k) => CUENTAS[k].id === a.uid)
    return email ? enviar(200, usuarioDe(email, a.uid)) : enviar(401, { msg: 'Sin sesión' })
  }
  if (url.pathname === '/auth/v1/logout') return enviar(204)

  if (url.pathname.startsWith('/rest/v1/rpc/')) {
    const r = await llamarRpc(actorDe(req), url.pathname.split('/').pop(), JSON.parse(cuerpo || '{}'))
    return r.error ? enviar(400, { message: r.error }) : enviar(200, r.rows[0].r ?? null)
  }
  if (url.pathname === '/rest/v1/catalogo_publico') {
    const r = await como(db, actorDe(req), 'select * from public.catalogo_publico order by sku')
    return r.error ? enviar(400, { message: r.error }) : enviar(200, r.rows)
  }
  if (url.pathname === '/rest/v1/user_roles') {
    const a = actorDe(req)
    const r = await como(db, a, 'select rol, nombre_visible, activo from public.user_roles where user_id = $1', [a.uid])
    return r.error ? enviar(400, { message: r.error }) : enviar(200, r.rows)
  }
  return enviar(404, { message: 'no disponible en la demo' })
}

// Postgres en memoria usa una sola conexión: las peticiones van en fila.
let fila = Promise.resolve()

http
  .createServer(async (req, res) => {
    const origen = req.headers.origin ?? ''
    if (/^http:\/\/localhost:\d+$/.test(origen)) res.setHeader('Access-Control-Allow-Origin', origen)
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, DELETE, OPTIONS')
    res.setHeader('Access-Control-Allow-Headers', req.headers['access-control-request-headers'] ?? '*')
    if (req.method === 'OPTIONS') {
      res.writeHead(204)
      return res.end()
    }
    const cuerpo = await leer(req)
    fila = fila.then(() =>
      atender(req, res, cuerpo).catch(() => {
        res.writeHead(500, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({ message: 'error_demo' }))
      }),
    )
  })
  .listen(PUERTO_API, '127.0.0.1')

const argumentos = ['node_modules/vite/bin/vite.js', '--port', String(PUERTO_WEB), '--strictPort']
if (!process.env.DEMO_NO_ABRIR) argumentos.push('--open')

spawn(process.execPath, argumentos, {
  stdio: 'inherit',
  env: {
    ...process.env,
    VITE_SUPABASE_URL: `http://localhost:${PUERTO_API}`,
    VITE_SUPABASE_ANON_KEY: 'clave-demo-local',
  },
})

console.log(`\nDemo lista en ${ORIGEN}\nPanel: ${ORIGEN}/panel  ·  contraseña del personal: demo`)
console.log(Object.keys(CUENTAS).join('\n'))
console.log(
  PASARELA.apiKey
    ? `Pagos en línea: pasarela Carsystem Pay en ${PASARELA.url}`
    : 'Aviso: falta PASARELA_API_KEY en .env.local; el pago en línea no funcionará.',
)

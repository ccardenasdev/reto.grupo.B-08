// Demo local sin cuentas ni claves: npm run demo
// Corre las migraciones y funciones reales sobre un Postgres en memoria. Supabase Auth es simulado
// (scripts/demo-auth.mjs): los correos se ven en /__demo/correos y el personal entra sin MFA.
// Nada de este archivo llega al despliegue: los datos se borran al cerrar.
import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import http from 'node:http'
import { manejarSeguimiento } from '../supabase/functions/_shared/consultar-seguimiento.ts'
import { manejarCrearSolicitud } from '../supabase/functions/_shared/crear-solicitud.ts'
import { manejarMake } from '../supabase/functions/_shared/negocio-make.ts'
import { manejarPago } from '../supabase/functions/_shared/pagar.ts'
import { como, crearBase, USUARIOS } from '../tests/db/harness.ts'
import { crearAuthDemo, leerToken } from './demo-auth.mjs'

const PUERTO_API = 54399
const PUERTO_WEB = 5173
const ORIGEN = `http://localhost:${PUERTO_WEB}`

const PERSONAL = {
  'dueno@demo.local': USUARIOS.dueno,
  'asesor@demo.local': USUARIOS.asesorA,
  'asesor2@demo.local': USUARIOS.asesorB,
  'bodega@demo.local': USUARIOS.bodega,
  'coordinadora@demo.local': USUARIOS.coordinadora,
  'gerencia@demo.local': USUARIOS.gerencia,
}

// Variables del servidor (sin prefijo VITE_, nunca llegan al navegador), por ejemplo MAKE_WEBHOOK_URL.
if (existsSync('.env.local')) process.loadEnvFile('.env.local')

const db = await crearBase()

const auth = crearAuthDemo({ db, origen: ORIGEN, personal: PERSONAL })
const actorDe = (req) => auth.actorDe(req)

const TIPOS = {
  p: 'jsonb', p_id: 'uuid', p_asesor: 'uuid', p_descuento: 'uuid', p_item: 'uuid',
  p_estado: 'public.estado_solicitud', p_canal: 'public.canal_solicitud', p_tipo: 'public.tipo_movimiento',
  p_motivo: 'text', p_sku: 'text', p_porcentaje: 'numeric', p_cantidad: 'integer',
  p_aprobar: 'boolean', p_disponible: 'boolean', p_activo: 'boolean',
  p_version: 'text', p_dataset: 'text', p_filas: 'jsonb', p_excluidas: 'text[]', p_accion: 'text',
  p_roas_simulado: 'numeric', p_eventos: 'jsonb',
  p_filtros: 'jsonb', p_pagina: 'integer', p_limite: 'integer', p_resultado: 'text',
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
  pasarela_pagar_pedido: 'select public.pasarela_pagar_pedido($1, $2, $3) as r',
}
const deps = {
  salt: 'solo-demo-local',
  origenes: [ORIGEN],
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

  const deAuth = await auth.atender(req, url, cuerpo)
  if (deAuth) {
    if (deAuth.html) {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
      return res.end(deAuth.html)
    }
    return enviar(deAuth.estado, deAuth.cuerpo)
  }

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
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS')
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
console.log(Object.keys(PERSONAL).join('\n'))
console.log(`Correos simulados (confirmación, contraseña, cambio de correo): http://localhost:${PUERTO_API}/__demo/correos`)
console.log('Pagos en línea: pasarela Carsystem Pay (simulador dentro de la base). Panel → Negocio → Pagos.')

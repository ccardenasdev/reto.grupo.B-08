// Supabase Auth simulado para el demo local (npm run demo). Imita lo que usa la app: registro con
// confirmación por correo, ingreso, recuperación y cambio de contraseña o correo por enlace, y MFA TOTP.
// Los "correos" no salen del equipo: se listan en /__demo/correos, con las plantillas reales, y en la consola.
// Nada de este archivo llega al despliegue.
import { createHmac, randomBytes, randomUUID } from 'node:crypto'
import { PLANTILLAS, renderizar } from './plantillas-correo.mjs'

const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'

function aBase32(buf) {
  let bits = 0
  let val = 0
  let out = ''
  for (const b of buf) {
    val = ((val << 8) | b) & 0xfff
    bits += 8
    while (bits >= 5) {
      out += B32[(val >>> (bits - 5)) & 31]
      bits -= 5
    }
  }
  return bits > 0 ? out + B32[(val << (5 - bits)) & 31] : out
}

function desdeBase32(s) {
  let bits = 0
  let val = 0
  const out = []
  for (const c of s) {
    val = ((val << 5) | B32.indexOf(c)) & 0xfff
    bits += 5
    if (bits >= 8) {
      out.push((val >>> (bits - 8)) & 255)
      bits -= 8
    }
  }
  return Buffer.from(out)
}

/** Código TOTP (RFC 6238, SHA-1, 30 s, 6 dígitos): el mismo que muestra una app de autenticación. */
export function codigoTotp(secreto, paso = Math.floor(Date.now() / 30000)) {
  const contador = Buffer.alloc(8)
  contador.writeBigUInt64BE(BigInt(paso))
  const h = createHmac('sha1', desdeBase32(secreto)).update(contador).digest()
  const o = h[h.length - 1] & 15
  const n = ((h[o] & 127) << 24) | (h[o + 1] << 16) | (h[o + 2] << 8) | h[o + 3]
  return String(n % 1e6).padStart(6, '0')
}

const totpValido = (secreto, codigo) => {
  const paso = Math.floor(Date.now() / 30000)
  return [-1, 0, 1].some((d) => codigoTotp(secreto, paso + d) === codigo)
}

// Como Supabase: SVG sin prefijo; supabase-js le agrega data:image/svg+xml al recibirlo.
const QR_DEMO = (
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 160"><rect width="160" height="160" fill="#f5f3ee"/>' +
    '<text x="80" y="70" font-family="sans-serif" font-size="13" text-anchor="middle" fill="#2b3036">Demo local:</text>' +
    '<text x="80" y="92" font-family="sans-serif" font-size="13" text-anchor="middle" fill="#2b3036">usa la clave</text></svg>'
)

const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url')

export const leerToken = (t) => {
  const partes = (t ?? '').split('.')
  try {
    return partes.length === 3 ? JSON.parse(Buffer.from(partes[1], 'base64url').toString()) : null
  } catch {
    return null
  }
}

const claveDebil = (c) => !(typeof c === 'string' && c.length >= 8 && /[a-z]/.test(c) && /[A-Z]/.test(c) && /[0-9]/.test(c))

const error = (estado, codigo, msg) => ({ estado, cuerpo: { code: estado, error_code: codigo, msg } })

/**
 * @param {{ db: import('@electric-sql/pglite').PGlite, origen: string, personal: Record<string, string> }} op
 *   personal: correo → id de las cuentas internas (clave "demo", sin MFA real: entran con aal2).
 */
export function crearAuthDemo({ db, origen, personal }) {
  const ahora = () => new Date().toISOString()
  const cuentas = new Map()
  for (const [email, id] of Object.entries(personal)) {
    cuentas.set(email, {
      id, email, clave: 'demo', interno: true, confirmado: ahora(), creado: '2026-11-08T00:00:00Z',
      metadata: {}, factores: [], ultimoIngreso: null, nuevoCorreo: null,
    })
  }
  const enlaces = new Map()
  const retos = new Map()
  const buzon = []

  const porId = (id) => [...cuentas.values()].find((c) => c.id === id)

  const usuario = (c) => ({
    id: c.id, aud: 'authenticated', role: 'authenticated', email: c.email,
    email_confirmed_at: c.confirmado, confirmed_at: c.confirmado, last_sign_in_at: c.ultimoIngreso,
    new_email: c.nuevoCorreo ?? undefined, created_at: c.creado, updated_at: ahora(),
    app_metadata: { provider: 'email', providers: ['email'] }, user_metadata: c.metadata,
    identities: [{ id: c.id, provider: 'email', identity_data: { email: c.email, sub: c.id } }],
    factors: c.factores.map((f) => ({
      id: f.id, factor_type: 'totp', status: f.estado, friendly_name: f.nombre, created_at: f.creado, updated_at: f.creado,
    })),
  })

  const sesion = (c, aal) => {
    const nivel = c.interno ? 'aal2' : aal
    const t = Math.floor(Date.now() / 1000)
    const amr = [{ method: 'password', timestamp: t }, ...(nivel === 'aal2' && !c.interno ? [{ method: 'totp', timestamp: t }] : [])]
    const pago = { sub: c.id, email: c.email, role: 'authenticated', aal: nivel, amr, iat: t, exp: t + 3600, session_id: randomUUID() }
    return {
      access_token: `${b64({ alg: 'none', typ: 'JWT' })}.${b64(pago)}.ZGVtbw`,
      token_type: 'bearer', expires_in: 3600, expires_at: t + 3600,
      refresh_token: `demo:${nivel}:${c.id}`, user: usuario(c),
    }
  }

  const destino = (redirect) => (redirect && redirect.startsWith(origen) ? redirect.split(/[?#]/)[0] : `${origen}/cuenta/verificar`)

  // Tipo de enlace → plantilla de supabase/templates.
  const PLANTILLA_DE = { email: 'confirmacion', recovery: 'recuperacion', email_change: 'cambio_correo' }
  const htmlCorreos = new Map()

  function guardarCorreo(clave, para, enlace, variables) {
    const id = randomUUID()
    const asunto = PLANTILLAS[clave].asunto
    htmlCorreos.set(id, renderizar(clave, variables))
    buzon.unshift({ id, para, asunto, enlace, fecha: ahora() })
    for (const viejo of buzon.splice(30)) htmlCorreos.delete(viejo.id)
    console.log(`\n📧 Correo simulado para ${para} · ${asunto}${enlace ? `\n   ${enlace}` : ''}\n`)
  }

  function enviarCorreo(tipo, para, cuenta, redirect, extra = {}) {
    const hash = randomBytes(24).toString('hex')
    enlaces.set(hash, { tipo, cuentaId: cuenta.id, expira: Date.now() + 3600_000, ...extra })
    const enlace = `${destino(redirect)}?token_hash=${hash}&type=${tipo}`
    guardarCorreo(PLANTILLA_DE[tipo], para, enlace, {
      Email: tipo === 'email_change' ? cuenta.email : para, NewEmail: extra.nuevo ?? '', RedirectTo: destino(redirect), TokenHash: hash,
    })
  }

  /** Avisos de seguridad de Supabase: contraseña, correo y verificación en dos pasos. */
  const avisar = (clave, cuenta, para = cuenta.email) => {
    if (!cuenta.interno) guardarCorreo(clave, para, '', { Email: para })
  }

  const factorVerificado = (c) => c.factores.some((f) => f.estado === 'verified')

  /** Identidad del token de la petición; un refresh token caduca si la cuenta ya no existe. */
  function actorDe(req) {
    const p = leerToken((req.headers.authorization ?? '').replace('Bearer ', ''))
    return p?.sub ? { rol: 'authenticated', uid: p.sub, aal: p.aal } : { rol: 'anon' }
  }

  const esc = (v) => String(v).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])
  const buzonHtml = () => `<!doctype html><meta charset="utf-8"><title>Correos de la demo</title>
<style>body{font:15px system-ui;margin:2rem;max-width:60rem;color:#1b1e22;background:#f5f3ee}li{background:#fff;border:1px solid #d9d5cb;border-radius:8px;padding:12px;margin:8px 0;list-style:none}a{color:#c2410c;word-break:break-all}small{color:#5d636b}</style>
<h1>Correos simulados de la demo</h1><p>Recarga para ver los nuevos. «Ver correo» lo muestra tal como llegaría. Cada enlace sirve una vez y vence en 1 hora.</p>
<ul>${buzon.map((m) => `<li><b>${esc(m.asunto)}</b><br><small>Para ${esc(m.para)} · ${m.fecha}</small><br><a href="/__demo/correos/${m.id}">Ver correo</a>${m.enlace ? ` · <a href="${esc(m.enlace)}">${esc(m.enlace)}</a>` : ''}</li>`).join('') || '<li>Sin correos todavía.</li>'}</ul>`

  /** Atiende /auth/v1/* y /__demo/*. Devuelve null si la ruta no es de Auth. */
  async function atender(req, url, cuerpo) {
    const ruta = url.pathname
    if (ruta === '/__demo/correos') return { estado: 200, html: buzonHtml() }
    if (ruta === '/__demo/correos.json') return { estado: 200, cuerpo: buzon }
    const correo = ruta.match(/^\/__demo\/correos\/([0-9a-f-]{36})$/)
    if (correo) {
      const html = htmlCorreos.get(correo[1])
      return html ? { estado: 200, html } : { estado: 404, cuerpo: { msg: 'Correo no encontrado' } }
    }
    if (!ruta.startsWith('/auth/v1/')) return null
    const d = cuerpo ? JSON.parse(cuerpo) : {}
    const redirect = url.searchParams.get('redirect_to')
    const actor = actorDe(req)
    const yo = actor.rol === 'authenticated' ? porId(actor.uid) : null

    if (ruta === '/auth/v1/signup' && req.method === 'POST') {
      const email = String(d.email ?? '').trim().toLowerCase()
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return error(400, 'email_address_invalid', 'Invalid email')
      if (claveDebil(d.password)) return error(422, 'weak_password', 'Password should contain lower, upper and digits')
      const existente = cuentas.get(email)
      if (existente?.confirmado) {
        // Como Supabase con confirmación: responde igual que a una cuenta nueva y no envía nada.
        return { estado: 200, cuerpo: { id: randomUUID(), email, identities: [], user_metadata: {}, created_at: ahora() } }
      }
      const c = existente ?? {
        id: randomUUID(), email, interno: false, confirmado: null, creado: ahora(), factores: [], ultimoIngreso: null, nuevoCorreo: null,
      }
      c.clave = d.password
      c.metadata = d.data ?? {}
      if (!existente) {
        cuentas.set(email, c)
        await db.query('insert into auth.users (id, email) values ($1, $2)', [c.id, email])
      }
      enviarCorreo('email', email, c, redirect)
      return { estado: 200, cuerpo: usuario(c) }
    }

    if (ruta === '/auth/v1/token' && req.method === 'POST') {
      const tipo = url.searchParams.get('grant_type')
      if (tipo === 'refresh_token') {
        const [, aal, id] = String(d.refresh_token ?? '').split(':')
        const c = porId(id)
        if (!c) return error(400, 'refresh_token_not_found', 'Invalid Refresh Token')
        // Si quitó el MFA, la sesión renovada ya no lo exige.
        return { estado: 200, cuerpo: sesion(c, aal === 'aal2' && factorVerificado(c) ? 'aal2' : 'aal1') }
      }
      const c = cuentas.get(String(d.email ?? '').trim().toLowerCase())
      if (!c || d.password !== c.clave) return error(400, 'invalid_credentials', 'Invalid login credentials')
      if (!c.confirmado) return error(400, 'email_not_confirmed', 'Email not confirmed')
      c.ultimoIngreso = ahora()
      return { estado: 200, cuerpo: sesion(c, 'aal1') }
    }

    if (ruta === '/auth/v1/verify' && req.method === 'POST') {
      const e = enlaces.get(String(d.token_hash ?? ''))
      const tipo = d.type === 'signup' ? 'email' : d.type
      if (!e || e.tipo !== tipo || e.expira < Date.now()) return error(403, 'otp_expired', 'Email link is invalid or has expired')
      enlaces.delete(String(d.token_hash))
      const c = porId(e.cuentaId)
      if (!c) return error(403, 'otp_expired', 'Email link is invalid or has expired')
      if (tipo === 'email') c.confirmado ??= ahora()
      if (tipo === 'email_change') {
        avisar('aviso_correo', c)
        cuentas.delete(c.email)
        c.email = e.nuevo
        c.nuevoCorreo = null
        cuentas.set(c.email, c)
        await db.query('update auth.users set email = $2 where id = $1', [c.id, c.email])
      }
      c.ultimoIngreso = ahora()
      return { estado: 200, cuerpo: sesion(c, 'aal1') }
    }

    if (ruta === '/auth/v1/resend' && req.method === 'POST') {
      const c = cuentas.get(String(d.email ?? '').trim().toLowerCase())
      if (c && !c.confirmado && d.type === 'signup') enviarCorreo('email', c.email, c, redirect)
      return { estado: 200, cuerpo: {} }
    }

    if (ruta === '/auth/v1/recover' && req.method === 'POST') {
      const c = cuentas.get(String(d.email ?? '').trim().toLowerCase())
      if (c?.confirmado) enviarCorreo('recovery', c.email, c, redirect)
      return { estado: 200, cuerpo: {} }
    }

    if (ruta === '/auth/v1/logout') return { estado: 204 }

    if (!yo) return error(401, 'session_not_found', 'Sin sesión')

    if (ruta === '/auth/v1/user' && req.method === 'GET') return { estado: 200, cuerpo: usuario(yo) }

    if (ruta === '/auth/v1/user' && req.method === 'PUT') {
      if ((d.password || d.email) && factorVerificado(yo) && actor.aal !== 'aal2') {
        return error(403, 'insufficient_aal', 'AAL2 required to update email or password')
      }
      if (d.password !== undefined) {
        if (claveDebil(d.password)) return error(422, 'weak_password', 'Password should contain lower, upper and digits')
        if (d.password === yo.clave) return error(422, 'same_password', 'New password should be different from the old password.')
        yo.clave = d.password
        avisar('aviso_contrasena', yo)
      }
      if (d.email) {
        const nuevo = String(d.email).trim().toLowerCase()
        if (cuentas.has(nuevo)) return error(422, 'email_exists', 'Email address already registered')
        yo.nuevoCorreo = nuevo
        enviarCorreo('email_change', nuevo, yo, redirect, { nuevo })
      }
      if (d.data && typeof d.data === 'object') {
        for (const [k, v] of Object.entries(d.data)) {
          if (v === null) delete yo.metadata[k]
          else yo.metadata[k] = v
        }
      }
      return { estado: 200, cuerpo: usuario(yo) }
    }

    if (ruta === '/auth/v1/factors' && req.method === 'POST') {
      if (yo.factores.length >= 10) return error(422, 'too_many_enrolled_mfa_factors', 'Too many factors')
      const f = { id: randomUUID(), secreto: aBase32(randomBytes(20)), estado: 'unverified', nombre: d.friendly_name ?? null, creado: ahora() }
      yo.factores.push(f)
      await db.query(`insert into auth.mfa_factors (id, user_id, status) values ($1, $2, 'unverified')`, [f.id, yo.id])
      const uri = `otpauth://totp/Carsystem:${encodeURIComponent(yo.email)}?secret=${f.secreto}&issuer=Carsystem`
      return { estado: 200, cuerpo: { id: f.id, type: 'totp', friendly_name: f.nombre, totp: { qr_code: QR_DEMO, secret: f.secreto, uri } } }
    }

    const m = ruta.match(/^\/auth\/v1\/factors\/([0-9a-f-]{36})(\/challenge|\/verify)?$/)
    if (m) {
      const f = yo.factores.find((x) => x.id === m[1])
      if (!f) return error(404, 'mfa_factor_not_found', 'Factor not found')
      if (m[2] === '/challenge') {
        const id = randomUUID()
        retos.set(id, { factor: f.id, expira: Date.now() + 300_000 })
        return { estado: 200, cuerpo: { id, type: 'totp', expires_at: Math.floor(Date.now() / 1000) + 300 } }
      }
      if (m[2] === '/verify') {
        const reto = retos.get(String(d.challenge_id ?? ''))
        if (!reto || reto.factor !== f.id || reto.expira < Date.now()) return error(422, 'mfa_challenge_expired', 'Challenge expired')
        if (!totpValido(f.secreto, String(d.code ?? ''))) return error(422, 'mfa_verification_failed', 'Invalid TOTP code entered')
        retos.delete(String(d.challenge_id))
        if (f.estado !== 'verified') {
          f.estado = 'verified'
          await db.query(`update auth.mfa_factors set status = 'verified' where id = $1`, [f.id])
          avisar('aviso_mfa_activada', yo)
        }
        return { estado: 200, cuerpo: sesion(yo, 'aal2') }
      }
      if (req.method === 'DELETE') {
        if (f.estado === 'verified' && actor.aal !== 'aal2') return error(403, 'insufficient_aal', 'AAL2 required')
        yo.factores = yo.factores.filter((x) => x.id !== f.id)
        await db.query('delete from auth.mfa_factors where id = $1', [f.id])
        if (f.estado === 'verified') avisar('aviso_mfa_desactivada', yo)
        return { estado: 200, cuerpo: { id: f.id } }
      }
    }

    return error(404, 'not_found', 'No disponible en la demo')
  }

  return { atender, actorDe, correos: () => [...cuentas.keys()] }
}

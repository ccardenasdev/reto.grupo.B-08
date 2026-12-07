// Reglas y mensajes de la cuenta. Supabase Auth vuelve a validar la contraseña
// (mínimo 8, mayúsculas, minúsculas y números) y la base valida los datos del cliente.
import { LIMITES, normalizarTelefono } from '../../supabase/functions/_shared/validacion'

export const CORREO_MAX = 120
export const CLAVE_MIN = 8
/** Supabase Auth guarda la contraseña con bcrypt, que solo usa los primeros 72 bytes. */
export const CLAVE_MAX = 72
export const CORREO_SOPORTE = 'soporte@carsystem.site'
/** Vigencia de los enlaces que enviamos por correo (otp_expiry en supabase/config.toml). */
export const VIGENCIA_ENLACE = '1 hora'
/** Segundos de espera antes de pedir otro correo (max_frequency en supabase/config.toml). */
export const ESPERA_REENVIO = 60

export type TipoCliente = 'taller' | 'particular'

export const correoValido = (v: string) => v.length <= CORREO_MAX && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v)

export function errorCorreo(v: string) {
  const c = v.trim()
  if (!c) return 'Escribe tu correo.'
  if (!correoValido(c)) return 'Escribe un correo válido, por ejemplo nombre@dominio.com.'
  return ''
}

export function errorNombre(v: string) {
  const n = v.trim()
  if (n.length < LIMITES.nombreMin) return 'Escribe tu nombre o el de tu taller.'
  if (n.length > LIMITES.nombreMax) return `Máximo ${LIMITES.nombreMax} caracteres.`
  return ''
}

export function errorTelefono(v: string) {
  const t = normalizarTelefono(v.trim())
  if (!t) return 'Escribe tu teléfono.'
  if (!/^\+?[0-9]{7,15}$/.test(t)) return 'Escribe un teléfono válido: de 7 a 15 números, puede empezar con +.'
  return ''
}

export const errorTipo = (v: string) => (v === 'taller' || v === 'particular' ? '' : 'Elige el tipo de cliente.')

export type Requisito = { id: string; texto: string; cumple: boolean }

export function requisitosClave(clave: string): Requisito[] {
  return [
    { id: 'largo', texto: `Al menos ${CLAVE_MIN} caracteres`, cumple: clave.length >= CLAVE_MIN },
    // Supabase Auth solo cuenta letras sin tilde (A-Z, a-z): la Ñ o la Á no cumplen este requisito.
    { id: 'mayuscula', texto: 'Una mayúscula (A-Z)', cumple: /[A-Z]/.test(clave) },
    { id: 'minuscula', texto: 'Una minúscula (a-z)', cumple: /[a-z]/.test(clave) },
    { id: 'numero', texto: 'Un número', cumple: /[0-9]/.test(clave) },
  ]
}

export function errorClaveNueva(clave: string) {
  if (!clave) return 'Escribe una contraseña.'
  if (new TextEncoder().encode(clave).length > CLAVE_MAX) return `Máximo ${CLAVE_MAX} caracteres.`
  const falta = requisitosClave(clave).filter((r) => !r.cumple)
  return falta.length ? `Le falta: ${falta.map((r) => r.texto[0].toLowerCase() + r.texto.slice(1)).join(', ')}.` : ''
}

export function errorConfirmacion(clave: string, confirmacion: string) {
  if (!confirmacion) return 'Vuelve a escribir la contraseña.'
  return clave === confirmacion ? '' : 'Las contraseñas no coinciden.'
}

/** Las contraseñas se normalizan igual al crearlas y al ingresar (tildes compuestas o separadas). */
export const normalizarClave = (v: string) => v.normalize('NFC')

/** A dónde llevan los enlaces de los correos: la misma app que los pidió (local o carsystem.site). */
export const urlVerificacion = () => `${window.location.origin}/cuenta/verificar`

const MENSAJES: Record<string, string> = {
  invalid_credentials: 'Correo o contraseña incorrectos.',
  email_not_confirmed: 'Aún no confirmas tu correo. Abre el enlace que te enviamos o pide uno nuevo.',
  user_already_exists: 'Ya existe una cuenta con ese correo. Ingresa o recupera tu contraseña.',
  email_exists: 'Ya existe una cuenta con ese correo. Ingresa o recupera tu contraseña.',
  weak_password: 'La contraseña no cumple los requisitos de seguridad.',
  same_password: 'La contraseña nueva debe ser distinta de la anterior.',
  over_email_send_rate_limit: 'Ya enviamos un correo hace poco. Espera un minuto y vuelve a intentarlo.',
  over_request_rate_limit: 'Demasiados intentos seguidos. Espera unos minutos.',
  otp_expired: 'El enlace venció o ya se usó.',
  email_address_invalid: 'Ese correo no es válido.',
  email_address_not_authorized: 'Por ahora no podemos enviar correos a esa dirección.',
  signup_disabled: 'El registro de cuentas está cerrado por ahora.',
  insufficient_aal: 'Primero confirma el código de tu app de autenticación.',
  mfa_verification_failed: 'Código incorrecto o vencido. Revisa la hora de tu teléfono y escribe el código actual.',
  mfa_challenge_expired: 'El código venció. Escribe el código actual de tu app.',
  mfa_factor_not_found: 'No encontramos tu verificación en dos pasos. Recarga la página.',
  session_not_found: 'Tu sesión terminó. Ingresa de nuevo.',
  user_not_found: 'Tu sesión terminó. Ingresa de nuevo.',
}

/** Mensaje en español para un error de Supabase Auth, sin revelar detalles internos. */
export function mensajeAuth(e: { code?: string; status?: number; message?: string } | null | undefined) {
  if (!e) return ''
  if (e.code && MENSAJES[e.code]) return MENSAJES[e.code]
  if (e.status === 429) return MENSAJES.over_request_rate_limit
  return 'No pudimos completar la operación. Inténtalo de nuevo en un momento.'
}

/**
 * El QR de MFA llega como SVG (supabase-js le antepone "data:image/svg+xml;utf-8,").
 * Se codifica para usarlo en <img>: así un "#" del SVG no corta la imagen y el marcado nunca
 * se inserta en la página.
 */
export function qrComoImagen(qr: string) {
  const marcado = qr.replace(/^data:image\/svg\+xml;(charset=)?utf-?8,/i, '')
  return marcado.trimStart().startsWith('<') ? `data:image/svg+xml;charset=utf-8,${encodeURIComponent(marcado)}` : qr
}

/** Iniciales para el avatar: "Taller El Pistón" → "TE". */
export function iniciales(nombre: string) {
  const partes = nombre.trim().split(/\s+/).filter(Boolean)
  return ((partes[0]?.[0] ?? '') + (partes[1]?.[0] ?? '')).toUpperCase() || '?'
}

/** "j***@dominio.com": para avisos donde no hace falta el correo completo. */
export function correoOculto(correo: string) {
  const [u, d] = correo.split('@')
  return d ? `${u.slice(0, 1)}${'•'.repeat(Math.max(2, Math.min(6, u.length - 1)))}@${d}` : correo
}

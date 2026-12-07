// Utilidades sin dependencias de Deno, para poder probar los manejadores en Node.

export type Rpc = (
  nombre: string,
  args: Record<string, unknown>,
) => PromiseLike<{ data: unknown; error: { message: string } | null }>

/** Pasarela Carsystem Pay. La clave de API vive solo en el servidor. */
export type Pasarela = {
  url: string
  apiKey: string
  timeoutMs?: number
  /** Solo para pruebas: espera fija entre reintentos y fetch sustituible. */
  esperaMs?: number
  fetch?: typeof fetch
}

export type Dependencias = {
  rpc: Rpc
  salt: string
  origenes: string[]
  /** Devuelve el id del usuario solo si el servidor de Auth valida el token. */
  obtenerUsuario: (token: string) => Promise<string | null>
  pasarela?: Pasarela
}

export function tokenDe(req: Request): string | null {
  const m = /^Bearer (.+)$/.exec(req.headers.get('authorization') ?? '')
  return m ? m[1] : null
}

export const TAMANO_MAXIMO_CUERPO = 16_384

export function cabecerasCors(req: Request, origenes: string[]): Record<string, string> {
  const origen = req.headers.get('origin') ?? ''
  const base: Record<string, string> = {
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'content-type, apikey, authorization, x-client-info',
    Vary: 'Origin',
  }
  if (origenes.includes(origen)) base['Access-Control-Allow-Origin'] = origen
  return base
}

export function json(cuerpo: unknown, estado: number, cors: Record<string, string>) {
  return new Response(JSON.stringify(cuerpo), {
    status: estado,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...cors },
  })
}

/** Prefiere la cabecera que fija el borde de la plataforma; x-forwarded-for puede venir del cliente. */
export function ipCliente(req: Request): string {
  return (
    req.headers.get('cf-connecting-ip') ??
    req.headers.get('x-real-ip') ??
    req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ??
    'desconocida'
  )
}

export async function hashIp(ip: string, salt: string): Promise<string> {
  const datos = new TextEncoder().encode(`${salt}:${ip}`)
  const hash = await crypto.subtle.digest('SHA-256', datos)
  return [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

export async function leerJson(req: Request): Promise<unknown | undefined> {
  const texto = await req.text()
  if (texto.length > TAMANO_MAXIMO_CUERPO) return undefined
  try {
    return JSON.parse(texto)
  } catch {
    return undefined
  }
}

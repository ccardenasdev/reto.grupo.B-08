import { cabecerasCors, hashIp, ipCliente, json, leerJson, type Dependencias } from './http.ts'

export const ERROR_GENERICO = 'No pudimos validar los datos. Verifica la información e inténtalo más tarde.'
const MAX_POR_VENTANA = 30
const DURACION_MINIMA_MS = 350

const esperar = (ms: number) => new Promise((r) => setTimeout(r, ms))

export async function manejarSeguimiento(
  req: Request,
  deps: Dependencias,
  duracionMinimaMs = DURACION_MINIMA_MS,
): Promise<Response> {
  const cors = cabecerasCors(req, deps.origenes)
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors })

  const inicio = Date.now()
  // Toda falla sale por aquí: mismo cuerpo, mismo estado y tiempo mínimo.
  const fallo = async () => {
    await esperar(Math.max(0, duracionMinimaMs - (Date.now() - inicio)))
    return json({ error: ERROR_GENERICO }, 400, cors)
  }

  if (req.method !== 'POST' || !deps.salt) return fallo()

  const ipHash = await hashIp(ipCliente(req), deps.salt)
  const limite = await deps.rpc('consumir_limite', {
    p_clave: `seguimiento:${ipHash}`,
    p_max: MAX_POR_VENTANA,
    p_ventana_seg: 600,
  })
  if (limite.error || limite.data !== true) return fallo()

  const cuerpo = (await leerJson(req)) as Record<string, unknown> | undefined
  // Un formato inválido también llega a la base para que cuente como intento.
  const codigo = typeof cuerpo?.codigo === 'string' ? cuerpo.codigo.trim().slice(0, 32) : ''
  const ultimos4 = typeof cuerpo?.ultimos4 === 'string' ? cuerpo.ultimos4.trim().slice(0, 4) : ''

  const r = await deps.rpc('consultar_seguimiento', {
    p_codigo: codigo,
    p_ultimos4: ultimos4,
    p_ip_hash: ipHash,
  })
  if (r.error || !r.data) return fallo()

  await esperar(Math.max(0, duracionMinimaMs - (Date.now() - inicio)))
  return json(r.data, 200, cors)
}

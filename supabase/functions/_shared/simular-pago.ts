import { cabecerasCors, hashIp, ipCliente, json, leerJson, type Dependencias } from './http.ts'

// Pasarela simulada: no recibe datos bancarios ni mueve dinero.
export async function manejarSimularPago(req: Request, deps: Dependencias): Promise<Response> {
  const cors = cabecerasCors(req, deps.origenes)
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors })
  const fallo = () => json({ error: 'No pudimos procesar el pago simulado.' }, 400, cors)
  if (req.method !== 'POST' || !deps.salt) return fallo()

  const ipHash = await hashIp(ipCliente(req), deps.salt)
  const limite = await deps.rpc('consumir_limite', { p_clave: `pago:${ipHash}`, p_max: 20, p_ventana_seg: 600 })
  if (limite.error || limite.data !== true) return fallo()

  const cuerpo = (await leerJson(req)) as Record<string, unknown> | undefined
  if (typeof cuerpo?.codigo !== 'string' || typeof cuerpo?.aprobar !== 'boolean') return fallo()

  const r = await deps.rpc('simular_pago', { p_codigo: cuerpo.codigo.trim().slice(0, 32), p_aprobar: cuerpo.aprobar })
  if (r.error || r.data !== true) return fallo()
  return json({ estado: cuerpo.aprobar ? 'aprobado_simulado' : 'rechazado_simulado' }, 200, cors)
}

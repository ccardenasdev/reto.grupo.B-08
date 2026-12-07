import { cabecerasCors, hashIp, ipCliente, json, leerJson, type Dependencias } from './http.ts'

// Cobro de un pedido con la pasarela Carsystem Pay, que corre dentro de la base (pasarela_pagar_pedido).
// El navegador solo envía el código del pedido, el medio de pago y la decisión del simulador del banco:
// el valor, el cliente y la clave de idempotencia salen de la base.

export const METODOS = ['PSE', 'TARJETA_CREDITO', 'TARJETA_DEBITO'] as const
export const SIMULACIONES = ['APROBADO', 'RECHAZADO', 'PENDIENTE', 'ERROR_TEMPORAL', 'TIMEOUT'] as const

/** Lo que devuelve pasarela_pagar_pedido: el resultado de la pasarela con su código HTTP. */
type RespuestaBase = {
  status: number
  body?: { ok?: boolean; data?: Record<string, unknown>; error?: { code?: string; retryable?: boolean } }
  referencia?: string
  valor?: number
}

// Con el simulador, ERROR_TEMPORAL aprueba en el intento 2 y TIMEOUT en el 3: tres intentos cubren ambos.
const INTENTOS = 3
const FINALES = new Set(['APROBADO', 'RECHAZADO', 'CANCELADO'])

const esperar = (ms: number) => (ms > 0 ? new Promise((r) => setTimeout(r, ms)) : Promise.resolve())
const texto = (v: unknown) => (typeof v === 'string' ? v : null)

function leerEntrada(e: Record<string, unknown> | undefined) {
  if (typeof e?.codigo !== 'string') return null
  const metodo = e.metodo_pago ?? 'PSE'
  // `aprobar` es el formato anterior del navegador; se acepta mientras quede alguna pestaña abierta con él.
  const simulacion = e.simulacion ?? (typeof e.aprobar === 'boolean' ? (e.aprobar ? 'APROBADO' : 'RECHAZADO') : undefined)
  if (!METODOS.includes(metodo as never) || !SIMULACIONES.includes(simulacion as never)) return null
  return { codigo: e.codigo.trim().slice(0, 32), metodo: metodo as string, simulacion: simulacion as string }
}

export async function manejarPago(req: Request, deps: Dependencias): Promise<Response> {
  const cors = cabecerasCors(req, deps.origenes)
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors })
  const fallo = (estado = 400) => json({ error: 'No pudimos procesar el pago.' }, estado, cors)
  if (req.method !== 'POST' || !deps.salt) return fallo()

  const ipHash = await hashIp(ipCliente(req), deps.salt)
  const limite = await deps.rpc('consumir_limite', { p_clave: `pago:${ipHash}`, p_max: 20, p_ventana_seg: 600 })
  if (limite.error || limite.data !== true) return fallo()

  const entrada = leerEntrada((await leerJson(req)) as Record<string, unknown> | undefined)
  if (!entrada) return fallo()

  // Cada intento usa la misma clave de idempotencia (la guarda el pedido): reintentar nunca cobra dos veces.
  let r: RespuestaBase | null = null
  let intentos = 0
  while (intentos < INTENTOS) {
    intentos++
    const res = await deps.rpc('pasarela_pagar_pedido', {
      p_codigo: entrada.codigo, p_metodo: entrada.metodo, p_simulacion: entrada.simulacion,
    })
    if (res.error || !res.data) return fallo(502)
    r = res.data as RespuestaBase
    const transitorio = r.status === 202 || r.status === 503 || r.status === 504
    if (!transitorio) break
    if (intentos < INTENTOS) await esperar(deps.esperaMs ?? 400)
  }

  const d = r?.body?.data
  const estado = texto(d?.estado)
  if (!r || r.status !== 201 || !d || !estado) return fallo(r && r.status >= 500 ? 502 : 400)

  return json({
    estado,
    id_transaccion: texto(d.id_transaccion),
    codigo_respuesta: texto(d.codigo_respuesta),
    mensaje: texto(d.mensaje),
    metodo_pago: texto(d.metodo_pago),
    fecha: texto(d.fecha_procesamiento) ?? texto(d.fecha),
    referencia: r.referencia ?? entrada.codigo,
    valor: Number(r.valor ?? d.valor),
    intentos,
  }, FINALES.has(estado) ? 200 : 202, cors)
}

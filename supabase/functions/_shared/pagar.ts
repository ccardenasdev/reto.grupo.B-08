import { cabecerasCors, hashIp, ipCliente, json, leerJson, type Dependencias, type Pasarela } from './http.ts'

// Cobro de un pedido a través de la pasarela Carsystem Pay (servidor a servidor).
// El navegador solo envía el código del pedido y la decisión del simulador del banco: el valor, el
// cliente y la clave de idempotencia salen de la base, y la clave de la API nunca llega al navegador.

type Preparado = {
  codigo: string
  total_cop: number
  idempotency_key: string
  nombre: string
  telefono: string
  correo: string | null
}

export type ResultadoPasarela = {
  estado: string
  id_transaccion: string | null
  codigo_respuesta: string | null
  fecha: string | null
}

const INTENTOS = 3

// La pasarela exige correo. Un pedido sin cuenta no tiene uno: se usa una dirección no entregable.
const correoDe = (p: Preparado) => p.correo ?? `pedido-${p.codigo.toLowerCase()}@carsystem.invalid`

const esperar = (ms: number) => new Promise((r) => setTimeout(r, ms))

function leerResultado(d: Record<string, unknown> | undefined): ResultadoPasarela | null {
  if (!d || typeof d.estado !== 'string') return null
  return {
    estado: d.estado,
    id_transaccion: typeof d.id_transaccion === 'string' ? d.id_transaccion : null,
    codigo_respuesta: typeof d.codigo_respuesta === 'string' ? d.codigo_respuesta : null,
    fecha: typeof d.fecha === 'string' ? d.fecha : null,
  }
}

async function llamar(p: Pasarela, ruta: string, init: RequestInit) {
  const f = p.fetch ?? fetch
  const res = await f(`${p.url.replace(/\/+$/, '')}/api${ruta}`, {
    ...init,
    headers: { 'Content-Type': 'application/json', 'X-API-Key': p.apiKey, ...(init.headers ?? {}) },
    signal: AbortSignal.timeout(p.timeoutMs ?? 10_000),
  })
  const cuerpo = (await res.json().catch(() => undefined)) as
    | { data?: Record<string, unknown>; error?: { code?: string; retryable?: boolean } }
    | undefined
  return { res, cuerpo }
}

/** Consulta el pago por referencia: sirve para conciliar cuando la respuesta original se perdió. */
async function consultar(p: Pasarela, codigo: string): Promise<ResultadoPasarela | null> {
  const { res, cuerpo } = await llamar(p, `/payments/reference/${encodeURIComponent(codigo)}`, { method: 'GET' })
  return res.ok ? leerResultado(cuerpo?.data) : null
}

/** Crea el cobro con la misma clave de idempotencia en cada intento. Reintenta lo que la pasarela marca como transitorio. */
export async function cobrar(p: Pasarela, d: Preparado, aprobar: boolean): Promise<ResultadoPasarela | null> {
  const cuerpo = JSON.stringify({
    referencia_pago: d.codigo,
    concepto: `Pedido ${d.codigo} Carsystem Repuestos`,
    valor: Number(d.total_cop),
    moneda: 'COP',
    metodo_pago: 'PSE',
    cliente: { nombre: d.nombre, correo: correoDe(d), telefono: d.telefono },
    simulacion: aprobar ? 'APROBADO' : 'RECHAZADO',
  })

  for (let intento = 1; intento <= INTENTOS; intento++) {
    try {
      const { res, cuerpo: r } = await llamar(p, '/payments', {
        method: 'POST',
        headers: { 'Idempotency-Key': d.idempotency_key },
        body: cuerpo,
      })
      if (res.status === 201) return leerResultado(r?.data)
      // Ya existe un cobro para este pedido (otro intento ganó o cambió la decisión): se concilia.
      if (res.status === 409) return await consultar(p, d.codigo)
      const transitorio = res.status === 202 || res.status === 503 || res.status === 504 || r?.error?.retryable === true
      if (!transitorio) return null
      const espera = Math.min(Number(res.headers.get('retry-after')) || 1, 3) * 1000
      if (intento < INTENTOS) await esperar(p.esperaMs ?? espera)
    } catch {
      // Red caída o tiempo agotado: la respuesta pudo perderse, se repite con la misma clave.
      if (intento < INTENTOS) await esperar(p.esperaMs ?? 1000)
    }
  }
  try {
    return await consultar(p, d.codigo)
  } catch {
    return null
  }
}

export async function manejarPago(req: Request, deps: Dependencias): Promise<Response> {
  const cors = cabecerasCors(req, deps.origenes)
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors })
  const fallo = (estado = 400) => json({ error: 'No pudimos procesar el pago.' }, estado, cors)
  if (req.method !== 'POST' || !deps.salt) return fallo()
  if (!deps.pasarela?.url || !deps.pasarela.apiKey) return fallo(503)

  const ipHash = await hashIp(ipCliente(req), deps.salt)
  const limite = await deps.rpc('consumir_limite', { p_clave: `pago:${ipHash}`, p_max: 20, p_ventana_seg: 600 })
  if (limite.error || limite.data !== true) return fallo()

  const entrada = (await leerJson(req)) as Record<string, unknown> | undefined
  if (typeof entrada?.codigo !== 'string' || typeof entrada?.aprobar !== 'boolean') return fallo()
  const codigo = entrada.codigo.trim().slice(0, 32)

  const prep = await deps.rpc('pasarela_preparar_pago', { p_codigo: codigo })
  if (prep.error || !prep.data) return fallo()
  const pedido = prep.data as Preparado

  const r = await cobrar(deps.pasarela, pedido, entrada.aprobar)
  if (!r) return fallo(502)

  const reg = await deps.rpc('pasarela_registrar_pago', {
    p_codigo: pedido.codigo, p_estado: r.estado, p_id_transaccion: r.id_transaccion, p_codigo_respuesta: r.codigo_respuesta,
  })
  if (reg.error) return fallo(502)

  const final = r.estado === 'APROBADO' || r.estado === 'RECHAZADO' || r.estado === 'CANCELADO'
  return json({ ...r, referencia: pedido.codigo, valor: Number(pedido.total_cop) }, final ? 200 : 202, cors)
}

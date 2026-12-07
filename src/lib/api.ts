import { SUPABASE_CLAVE_PUBLICA, SUPABASE_URL, supabase } from './supabase'

export type RespuestaSolicitud = {
  codigo: string
  total_cop: number
  descuento_tipo?: 'mayorista' | 'bienvenida' | null
  descuento_pct?: number
  metodo_pago?: string
}
export type ResultadoSeguimiento = {
  estado: string
  recibida_at: string
  items: { producto: string; cantidad: number }[]
}

// Si hay sesión se envía el token: el servidor lo verifica y de ahí saca la identidad.
async function llamar(funcion: string, cuerpo: unknown) {
  const { data } = await supabase.auth.getSession()
  return fetch(`${SUPABASE_URL}/functions/v1/${funcion}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      apikey: SUPABASE_CLAVE_PUBLICA,
      ...(data.session ? { Authorization: `Bearer ${data.session.access_token}` } : {}),
    },
    body: JSON.stringify(cuerpo),
  })
}

export async function enviarSolicitud(
  cuerpo: unknown,
): Promise<{ ok: true; datos: RespuestaSolicitud } | { ok: false; error: string }> {
  try {
    const res = await llamar('crear-solicitud', cuerpo)
    const datos = await res.json()
    if (!res.ok) return { ok: false, error: datos.error ?? 'No pudimos enviar la solicitud.' }
    return { ok: true, datos }
  } catch {
    return { ok: false, error: 'No pudimos conectar con el servicio. Inténtalo de nuevo.' }
  }
}

export const ERROR_SEGUIMIENTO = 'No pudimos validar los datos. Verifica la información e inténtalo más tarde.'

export async function consultarSeguimiento(codigo: string, ultimos4: string): Promise<ResultadoSeguimiento | null> {
  try {
    const res = await llamar('consultar-seguimiento', { codigo, ultimos4 })
    return res.ok ? await res.json() : null
  } catch {
    return null
  }
}

export type MetodoPago = 'PSE' | 'TARJETA_CREDITO' | 'TARJETA_DEBITO'
/** Decisión del simulador del banco: no hay un banco real detrás. */
export type SimulacionPago = 'APROBADO' | 'RECHAZADO' | 'PENDIENTE' | 'ERROR_TEMPORAL' | 'TIMEOUT'

export type ResultadoPago = {
  /** APROBADO, RECHAZADO o CANCELADO son finales; PENDIENTE espera la confirmación del banco. */
  estado: string
  id_transaccion: string | null
  codigo_respuesta: string | null
  mensaje: string | null
  metodo_pago: MetodoPago | null
  fecha: string | null
  referencia: string
  valor: number
  /** Veces que se llamó a la pasarela con la misma clave de idempotencia. */
  intentos: number
}

/** Cobra el pedido con la pasarela Carsystem Pay. `null` si no se pudo procesar. */
export async function pagar(codigo: string, metodo_pago: MetodoPago, simulacion: SimulacionPago): Promise<ResultadoPago | null> {
  try {
    const res = await llamar('pagar', { codigo, metodo_pago, simulacion })
    return res.ok ? await res.json() : null
  } catch {
    return null
  }
}

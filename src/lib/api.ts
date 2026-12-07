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

export type ResultadoPago = {
  estado: string
  id_transaccion: string | null
  codigo_respuesta: string | null
  fecha: string | null
  referencia: string
  valor: number
}

/** Cobra el pedido a través de la pasarela Carsystem Pay. `null` si no se pudo procesar. */
export async function pagar(codigo: string, aprobar: boolean): Promise<ResultadoPago | null> {
  try {
    const res = await llamar('pagar', { codigo, aprobar })
    return res.ok ? await res.json() : null
  } catch {
    return null
  }
}

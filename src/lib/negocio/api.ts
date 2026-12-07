import { supabase } from '../supabase'

export type ResultadoMake = {
  modo: 'jurado_2min' | 'produccion'
  plazo_minutos: number
  max_mensajes: number
  destino: string
  enviados: number
  fallidos: number
  eventos: { evento: string; http_status: number; payload: Record<string, unknown> }[]
}

/** Pide a la Edge Function negocio-make que revise y envíe avisos. La URL del webhook nunca llega aquí. */
export async function avisarMake(
  accion: 'sla' | 'roas',
  roasSimulado?: number,
): Promise<{ ok: true; datos: ResultadoMake } | { ok: false; error: string }> {
  try {
    const { data, error } = await supabase.functions.invoke('negocio-make', {
      body: { accion, ...(roasSimulado === undefined ? {} : { roas_simulado: roasSimulado }) },
    })
    if (!error) return { ok: true, datos: data as ResultadoMake }
    const respuesta = (error as { context?: Response }).context
    const cuerpo = respuesta && typeof respuesta.json === 'function' ? await respuesta.json().catch(() => null) : null
    return { ok: false, error: typeof cuerpo?.error === 'string' ? cuerpo.error : 'No se pudo contactar el servicio de avisos.' }
  } catch {
    return { ok: false, error: 'No se pudo contactar el servicio de avisos.' }
  }
}

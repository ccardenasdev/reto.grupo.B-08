import { cabecerasCors, json, leerJson, tokenDe, type Rpc } from './http.ts'

// Avisos del frente de negocio al webhook de Make (seguimiento SLA y ROAS bajo el umbral).
// 1. La base decide qué avisar con el token del usuario: así valida que sea gerencia o dueño con MFA.
// 2. Esta función envía cada aviso a Make. La URL del webhook vive solo aquí (MAKE_WEBHOOK_URL);
//    sin ella los avisos quedan en un receptor local de prueba, como en el módulo original.
// 3. Lo que respondió Make se registra con service_role: el navegador no puede escribir ese registro.

export type DependenciasMake = {
  rpcComoUsuario: (token: string, nombre: string, args: Record<string, unknown>) => ReturnType<Rpc>
  rpcServicio: Rpc
  origenes: string[]
  webhookUrl: string
  timeoutMs?: number
  /** Solo para pruebas. */
  fetch?: typeof fetch
}

type Preparado = {
  modo: 'jurado_2min' | 'produccion'
  plazo_minutos: number
  max_mensajes: number
  eventos: { evento: string; payload: Record<string, unknown> }[]
}

export const DESTINO_LOCAL = 'local://make-webhook-sink'

async function enviar(deps: DependenciasMake, cuerpo: Record<string, unknown>) {
  if (!deps.webhookUrl) {
    return { http_status: 200, respuesta: { ok: true, receptor: 'make-sink-local', recibido_at: new Date().toISOString() } }
  }
  try {
    const res = await (deps.fetch ?? fetch)(deps.webhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(cuerpo),
      signal: AbortSignal.timeout(deps.timeoutMs ?? 10_000),
    })
    const texto = await res.text().catch(() => '')
    return { http_status: res.status, respuesta: { ok: res.ok, status: res.status, body: texto.slice(0, 500) } }
  } catch {
    return { http_status: 502, respuesta: { ok: false, error: 'No se pudo conectar con el webhook de Make' } }
  }
}

export async function manejarMake(req: Request, deps: DependenciasMake): Promise<Response> {
  const cors = cabecerasCors(req, deps.origenes)
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors })
  if (req.method !== 'POST') return json({ error: 'Método no permitido.' }, 405, cors)

  const token = tokenDe(req)
  if (!token) return json({ error: 'Inicia sesión para continuar.' }, 401, cors)

  const entrada = (await leerJson(req)) as Record<string, unknown> | undefined
  const accion = entrada?.accion
  const roas = entrada?.roas_simulado
  if ((accion !== 'sla' && accion !== 'roas') || (roas !== undefined && roas !== null && typeof roas !== 'number')) {
    return json({ error: 'Revisa los datos ingresados.' }, 400, cors)
  }

  const prep = await deps.rpcComoUsuario(token, 'negocio_make_preparar', {
    p_accion: accion,
    p_roas_simulado: typeof roas === 'number' ? roas : null,
  })
  if (prep.error) {
    const m = prep.error.message
    // Sesión vencida o token inválido: PostgREST responde con un error de JWT.
    if (/jwt/i.test(m)) return json({ error: 'Inicia sesión para continuar.' }, 401, cors)
    // no_autorizado: rol sin acceso o sin MFA. permission denied: token sin sesión (anon).
    const prohibido = m.includes('no_autorizado') || m.includes('permission denied')
    return json({ error: prohibido ? 'No tienes permiso para esta operación.' : 'Revisa los datos ingresados.' }, prohibido ? 403 : 400, cors)
  }
  const p = prep.data as Preparado
  const destino = deps.webhookUrl ? 'make' : DESTINO_LOCAL

  const registros = []
  for (const e of p.eventos) {
    const r = await enviar(deps, { evento: e.evento, ...e.payload })
    registros.push({ evento: e.evento, destino, modo: p.modo, payload: e.payload, ...r })
  }

  if (registros.length > 0) {
    const reg = await deps.rpcServicio('negocio_make_registrar', { p_eventos: registros })
    if (reg.error) return json({ error: 'Los avisos se enviaron, pero no se pudieron registrar.' }, 502, cors)
  }

  return json({
    modo: p.modo,
    plazo_minutos: p.plazo_minutos,
    max_mensajes: p.max_mensajes,
    destino,
    enviados: registros.length,
    fallidos: registros.filter((r) => r.http_status < 200 || r.http_status >= 300).length,
    eventos: registros.map((r) => ({ evento: r.evento, http_status: r.http_status, payload: r.payload })),
  }, 200, cors)
}

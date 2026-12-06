/**
 * Integración con Make (webhooks) y motor de Seguimiento SLA.
 * Regla 1: "la API avisa al webhook de Make; para la prueba del jurado el plazo baja a 2 minutos."
 * Regla 2: "máximo dos mensajes" por solicitud.
 * Regla 3: "alerta en Make cuando el ROAS cae bajo el umbral".
 */
export function obtenerConfigMake(db) {
  const rows = db.prepare('SELECT clave, valor FROM config_negocio').all()
  const cfg = Object.fromEntries(rows.map((r) => [r.clave, r.valor]))
  const modoJurado = cfg.modo_jurado_2min === 'true'
  const plazoMinutos = modoJurado ? 2 : Number(cfg.plazo_seguimiento_minutos ?? 120)
  return {
    modo_jurado_2min: modoJurado,
    plazo_efectivo_minutos: plazoMinutos,
    max_mensajes: Math.min(2, Number(cfg.max_mensajes_seguimiento ?? 2)),
    make_webhook_url: cfg.make_webhook_url ?? 'local://make-webhook-sink',
    roas_umbral_minimo: Number(cfg.roas_umbral_minimo ?? 2.5),
  }
}

export async function enviarWebhookMake(db, { evento, payload, fetchFn = fetch }) {
  const cfg = obtenerConfigMake(db)
  const url = cfg.make_webhook_url
  let status = 200
  let respuesta = { ok: true, receptor: 'make-sink-local', recibido_at: new Date().toISOString() }

  if (url && !url.startsWith('local://')) {
    try {
      const res = await fetchFn(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ evento, ...payload }),
      })
      status = res.status
      const text = await res.text()
      respuesta = { ok: res.ok, status: res.status, body: text.slice(0, 500) }
    } catch (err) {
      status = 502
      respuesta = { ok: false, error: err?.message ?? 'Error al conectar con webhook Make' }
    }
  }

  db.prepare(`
    INSERT INTO make_webhooks_log (evento, destino_url, modo, http_status, payload_json, respuesta_json)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(
    evento,
    url,
    cfg.modo_jurado_2min ? 'jurado_2min' : 'produccion_120min',
    status,
    JSON.stringify({ evento, ...payload }),
    JSON.stringify(respuesta),
  )

  return { ok: status >= 200 && status < 300, status, evento, destino_url: url, payload, respuesta }
}

/**
 * Revisa solicitudes pendientes de precio cuyo tiempo desde recibida_at superó el plazo (2 min en modo jurado, 120 min en prod)
 * y envía aviso al webhook de Make respetando estrictamente el máximo de 2 mensajes.
 */
export async function verificarSeguimientosVencidos(db, { ahora = new Date(), fetchFn = fetch } = {}) {
  const cfg = obtenerConfigMake(db)
  const plazoMs = cfg.plazo_efectivo_minutos * 60 * 1000
  const pendientes = db.prepare(`
    SELECT * FROM solicitudes
    WHERE precio_enviado_at IS NULL
      AND estado IN ('recibida', 'en_revision')
      AND mensajes_enviados < ?
  `).all(cfg.max_mensajes)

  const avisosEnviados = []

  for (const sol of pendientes) {
    const recibidaMs = new Date(sol.recibida_at).getTime()
    const transcurridoMs = ahora.getTime() - recibidaMs
    if (transcurridoMs >= plazoMs) {
      const siguienteMsg = sol.mensajes_enviados + 1
      const res = await enviarWebhookMake(db, {
        evento: 'seguimiento_sla_vencido',
        fetchFn,
        payload: {
          solicitud_codigo: sol.codigo,
          tipo_cliente: sol.tipo_cliente,
          campana_origen: sol.campana_origen,
          regla_segmento: sol.regla_segmento,
          mensaje_numero: siguienteMsg,
          max_mensajes: cfg.max_mensajes,
          plazo_minutos: cfg.plazo_efectivo_minutos,
          minutos_transcurridos: Number((transcurridoMs / 60000).toFixed(2)),
          modo_jurado_2min: cfg.modo_jurado_2min,
        },
      })

      db.prepare(`
        UPDATE solicitudes
        SET mensajes_enviados = ?, alerta_make_at = ?
        WHERE id = ?
      `).run(siguienteMsg, ahora.toISOString(), sol.id)

      avisosEnviados.push({ codigo: sol.codigo, mensaje_numero: siguienteMsg, webhook: res })
    }
  }

  return {
    modo_jurado_2min: cfg.modo_jurado_2min,
    plazo_efectivo_minutos: cfg.plazo_efectivo_minutos,
    max_mensajes: cfg.max_mensajes,
    avisos_enviados: avisosEnviados.length,
    detalles: avisosEnviados,
  }
}

export async function verificarYAlertarRoasMake(db, { roasSimulado = null, campanaId = null, fetchFn = fetch } = {}) {
  const cfg = obtenerConfigMake(db)
  const rows = campanaId
    ? db.prepare('SELECT * FROM campanas WHERE campana_id = ?').all(campanaId)
    : db.prepare('SELECT * FROM campanas WHERE inversion_cop > 0').all()

  const alertas = []
  for (const c of rows) {
    const roasActual = roasSimulado !== null ? Number(roasSimulado) : Number((c.valor_ventas_cop / c.inversion_cop).toFixed(2))
    if (roasActual < cfg.roas_umbral_minimo) {
      const res = await enviarWebhookMake(db, {
        evento: 'alerta_roas_bajo_umbral',
        fetchFn,
        payload: {
          campana_id: c.campana_id,
          nombre: c.nombre,
          canal: c.canal,
          inversion_cop: c.inversion_cop,
          valor_ventas_cop: c.valor_ventas_cop,
          roas_actual: roasActual,
          roas_umbral_minimo: cfg.roas_umbral_minimo,
          accion_sugerida: 'Pausar conjuntos de bajo retorno o aplicar escenario -20 % inversión',
        },
      })
      alertas.push({ campana_id: c.campana_id, roas_actual: roasActual, webhook: res })
    }
  }

  return { umbral_roas: cfg.roas_umbral_minimo, alertas_disparadas: alertas.length, alertas }
}

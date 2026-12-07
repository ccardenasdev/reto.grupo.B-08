import { describe, it, before } from 'node:test'
import assert from 'node:assert/strict'
import { crearDb } from '../src/db.mjs'
import { obtenerPanelMarketing } from '../src/engine/marketing.mjs'
import { verificarSeguimientosVencidos, verificarYAlertarRoasMake } from '../src/engine/make.mjs'
import { createApp } from '../src/server.mjs'

describe('Marketing Digital y Seguimiento Make (2 min prueba del jurado)', () => {
  let db

  before(() => {
    db = crearDb(':memory:')
  })

  it('Tiene mínimo 3 campañas con ROAS y calcula escenario -20 % de inversión', () => {
    const panel = obtenerPanelMarketing(db, { recorteInversionPct: 20 })
    assert.ok(panel.resumen_pauta.campanas_con_roas >= 3)
    assert.ok(panel.campanas.some((c) => c.campana_id === 'WA-CMP01'))
    assert.ok(panel.campanas.some((c) => c.campana_id === 'WA-LANZ01' && c.es_lanzamiento === 1))
    assert.ok(panel.simulacion_recorte.ahorro_inversion_cop > 0)
    assert.ok(panel.simulacion_recorte.roas_proyectado >= panel.resumen_pauta.roas_global)
  })

  it('Analiza psicología del consumidor por segmento, etapas de fricción y 22 publicaciones reales', () => {
    const todos = obtenerPanelMarketing(db, { recorteInversionPct: 20, segmento: 'todos', palanca: 'dolor_especifico' })
    assert.equal(todos.psicologia_consumidor.total_publicaciones_analizadas, 22)
    assert.equal(todos.psicologia_consumidor.etapas_friccion.length, 4)
    assert.ok(todos.psicologia_consumidor.rendimiento_por_gatillo.length >= 4)
    assert.equal(todos.palanca_activa.id, 'dolor_especifico')

    const taller = obtenerPanelMarketing(db, { recorteInversionPct: 20, segmento: 'taller', palanca: 'aversion_perdida_sla' })
    assert.ok(taller.campanas.some((c) => c.campana_id === 'CMP-03'))
    assert.ok(taller.psicologia_consumidor.total_publicaciones_analizadas < 22)
  })

  it('Dispara alerta en Make cuando el ROAS cae bajo el umbral configurado', async () => {
    const r = await verificarYAlertarRoasMake(db, { roasSimulado: 1.2 })
    assert.ok(r.alertas_disparadas >= 3)
    const log = db.prepare("SELECT * FROM make_webhooks_log WHERE evento = 'alerta_roas_bajo_umbral'").all()
    assert.ok(log.length >= 3)
  })

  it('Seguimiento Make avisa a los 2 minutos en modo jurado y respeta máximo 2 mensajes', async () => {
    // Asegurar solicitud pendiente de más de 2 minutos
    const hace3Min = new Date(Date.now() - 3 * 60 * 1000).toISOString()
    db.prepare(`
      INSERT INTO solicitudes (
        id, codigo, estado, canal, tipo_cliente, vehiculo, campana_origen,
        regla_segmento, metodo_pago, subtotal_cop, descuento_cop, total_cop, costo_total_cop,
        margen_final_pct, items_json, contacto_enmascarado, mensajes_enviados, recibida_at
      ) VALUES ('sol-sla-test', 'CS-SLA-2MIN', 'recibida', 'web', 'taller', 'Spark GT 2019', 'WA-CMP01',
        'taller_estandar', 'contra_entrega', 128000, 0, 128000, 82000, 35.9, '[{"sku":"FR-101","cantidad":1}]', 'TA*** · ***-***-1234', 0, ?)
    `).run(hace3Min)

    const r1 = await verificarSeguimientosVencidos(db)
    assert.ok(r1.modo_jurado_2min)
    assert.equal(r1.plazo_efectivo_minutos, 2)
    assert.ok(r1.detalles.some((d) => d.codigo === 'CS-SLA-2MIN' && d.mensaje_numero === 1))

    const r2 = await verificarSeguimientosVencidos(db)
    assert.ok(r2.detalles.some((d) => d.codigo === 'CS-SLA-2MIN' && d.mensaje_numero === 2))

    // Tercer intento: no debe enviar porque el máximo es 2 mensajes
    const r3 = await verificarSeguimientosVencidos(db)
    assert.equal(r3.detalles.some((d) => d.codigo === 'CS-SLA-2MIN'), false)
  })

  it('Integración HTTP guarda código de campaña ?c=WA-CMP01 al crear solicitud', async () => {
    const app = createApp(db)
    await new Promise((resolve) => app.listen(0, '127.0.0.1', resolve))
    const { port } = app.address()
    try {
      const res = await fetch(`http://127.0.0.1:${port}/api/solicitudes`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          tipo_cliente: 'particular',
          cliente_registrado: false,
          campana: 'WA-CMP01',
          nombre: 'Laura Gómez',
          telefono: '3007778899',
          vehiculo: 'Mazda 3 2018',
          items: [{ sku: 'FR-101', cantidad: 1 }],
        }),
      })
      assert.equal(res.status, 201)
      const data = await res.json()
      assert.equal(data.solicitud.campana_origen, 'WA-CMP01')
    } finally {
      app.close()
    }
  })
})

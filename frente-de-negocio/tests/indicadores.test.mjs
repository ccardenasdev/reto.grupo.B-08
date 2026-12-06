import { describe, it, before } from 'node:test'
import assert from 'node:assert/strict'
import { crearDb } from '../src/db.mjs'
import { calcularMediana, calcularNueveIndicadores } from '../src/engine/indicadores.mjs'
import { createApp } from '../src/server.mjs'

describe('9 Indicadores (Bootcamp 2 Carsystem 360 · Reto Grupo B-08)', () => {
  let db

  before(() => {
    db = crearDb(':memory:')
  })

  it('Calcula correctamente la mediana (MEDIAN) para arreglos pares e impares', () => {
    assert.equal(calcularMediana([]), null)
    assert.equal(calcularMediana([1, 4, 8]), 4)
    assert.equal(calcularMediana([0.2, 0.4, 4, 6]), 2.2)
  })

  it('Retorna los 9 indicadores con línea base, meta y contexto COT-01 / INV-01', () => {
    const res = calcularNueveIndicadores(db)
    assert.equal(res.reto_contexto.cotizaciones_base, 96)
    assert.equal(res.reto_contexto.perdidas_base, 52)
    assert.equal(res.reto_contexto.tasa_cierre_base_pct, 45.8)
    assert.equal(res.reto_contexto.mediana_horas_base, 4)
    assert.equal(res.reto_contexto.inv_hoja_unidades, 284)
    assert.equal(res.reto_contexto.inv_fisicas_unidades, 127)

    assert.equal(res.indicadores.length, 9)
    const ids = res.indicadores.map((i) => i.id)
    assert.deepEqual(ids, [
      'tiempo_respuesta',
      'respuestas_automaticas',
      'tasa_cierre',
      'cotizaciones_con_canal',
      'recuperadas_recordatorio',
      'venta_cruzada',
      'conversion_segmento',
      'roas_campana',
      'conversion_ab',
    ])
    for (const ind of res.indicadores) {
      assert.ok(ind.linea_base && ind.meta && ind.actual_mesa)
      assert.ok(['cumple', 'en_curso', 'atencion'].includes(ind.estado))
    }
    assert.ok(res.desglose.por_segmento.length === 2)
    assert.ok(res.desglose.roas_campanas.length >= 3)
    assert.ok(res.desglose.ab_recordatorio.length === 2)
    assert.ok(res.desglose.ganadora_ab?.variante === 'A' || res.desglose.ganadora_ab?.variante === 'B')
  })

  it('Detecta incremento de venta cruzada (#6) al crear solicitud multi-SKU y responde GET /api/indicadores HTTP 200', async () => {
    const server = createApp(db)
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
    const { port } = server.address()
    const base = `http://127.0.0.1:${port}`

    try {
      const rAntes = await fetch(`${base}/api/indicadores`)
      assert.equal(rAntes.status, 200)
      const dataAntes = await rAntes.json()
      const vcAntes = dataAntes.desglose.ventas_cruzadas_count

      const post = await fetch(`${base}/api/solicitudes`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          nombre: 'Taller Cross Sell Test',
          telefono: '3001234567',
          vehiculo: 'Mazda 3 2020',
          tipo_cliente: 'taller',
          campana: 'WA-CMP01',
          metodo_pago: 'contra_entrega',
          cliente_registrado: true,
          items: [
            { sku: 'FI-602', cantidad: 3 },
            { sku: 'FR-101', cantidad: 2 },
          ],
        }),
      })
      assert.equal(post.status, 201)

      const rDespues = await fetch(`${base}/api/indicadores`)
      assert.equal(rDespues.status, 200)
      const dataDespues = await rDespues.json()
      assert.equal(dataDespues.desglose.ventas_cruzadas_count, vcAntes + 1)
      const indVc = dataDespues.indicadores.find((i) => i.id === 'venta_cruzada')
      assert.equal(indVc.estado, 'cumple')
    } finally {
      server.close()
    }
  })
})

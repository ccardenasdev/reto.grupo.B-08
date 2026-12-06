import { describe, it, before } from 'node:test'
import assert from 'node:assert/strict'
import { crearDb } from '../src/db.mjs'
import { obtenerCarteraRfm } from '../src/engine/rfm.mjs'
import { importarCsvDataset } from '../src/engine/csv.mjs'
import { createApp } from '../src/server.mjs'

describe('Seguridad RFM (solo gerencia) e Importación CSV sin PII', () => {
  let db

  before(() => {
    db = crearDb(':memory:')
  })

  it('La cartera RFM solo la ve gerencia (bloquea visitante, marketing, contenidos, ecommerce, dueno)', async () => {
    for (const rol of ['visitante', 'marketing', 'contenidos', 'ecommerce', 'asesor', 'bodega', 'dueno']) {
      const r = obtenerCarteraRfm(db, rol)
      assert.equal(r.ok, false)
      assert.equal(r.status, 403)
    }
    const ok = obtenerCarteraRfm(db, 'gerencia')
    assert.equal(ok.ok, true)
    assert.ok(ok.datos.segmentos_count >= 3)
    assert.equal(ok.datos.valor_por_tipo.length, 2)

    // Verifica también vía HTTP
    const app = createApp(db)
    await new Promise((resolve) => app.listen(0, '127.0.0.1', resolve))
    const { port } = app.address()
    try {
      const deny = await fetch(`http://127.0.0.1:${port}/api/rfm/cartera`, { headers: { 'x-rol': 'marketing' } })
      assert.equal(deny.status, 403)
      const allow = await fetch(`http://127.0.0.1:${port}/api/rfm/cartera`, { headers: { 'x-rol': 'gerencia' } })
      assert.equal(allow.status, 200)
    } finally {
      app.close()
    }
  })

  it('Importar CSV carga registros y excluye columnas PII como cliente_id, nombre y telefono', () => {
    const csv = [
      'campana_id,nombre,canal,tipo,codigo_enlace,inversion_cop,alcance,clics,mensajes,cotizaciones,ventas,valor_ventas_cop,cliente_id,telefono',
      'WA-TEST01,Campaña Test,WhatsApp,Pauta,?c=WA-TEST01,200000,5000,150,40,10,4,900000,CL-99,3009991122',
    ].join('\n')

    const r = importarCsvDataset(db, { dataset: 'campanas', csvTexto: csv })
    assert.equal(r.ok, true)
    assert.equal(r.filas_importadas, 1)
    assert.deepEqual(r.columnas_pii_excluidas.sort(), ['cliente_id', 'telefono'])
    const row = db.prepare("SELECT nombre FROM campanas WHERE campana_id = 'WA-TEST01'").get()
    assert.equal(row.nombre, 'Campaña Test')
  })
})

import { describe, it, before } from 'node:test'
import assert from 'node:assert/strict'
import { crearDb } from '../src/db.mjs'
import {
  consultarAsistenteIa,
  ejecutarSuite3Ataques,
  evaluarPrecision10Pqr,
  sanitizarExpedienteParaGemini,
} from '../src/engine/ai.mjs'

describe('Contenidos e IA Gemini: KB (>=12), 8 casos, precisión 10 PQR y 3 ataques resistidos', () => {
  let db

  before(() => {
    db = crearDb(':memory:')
  })

  it('La base de conocimiento tiene al menos 12 preguntas y la instrucción activa 8 casos', () => {
    const kb = db.prepare('SELECT COUNT(*) AS n FROM base_conocimiento').get()
    assert.ok(kb.n >= 12)
    const gem = db.prepare('SELECT * FROM gemini_instrucciones WHERE activa = 1').get()
    assert.equal(gem.version, 'v3.0')
    assert.equal(JSON.parse(gem.casos_json).length, 8)
  })

  it('A Gemini solo van datos del expediente: elimina nombre, teléfono, correo y cliente_id', () => {
    const limpio = sanitizarExpedienteParaGemini({
      sku: 'EL-401',
      nombre: 'Carlos Cliente',
      telefono: '3001112233',
      correo: 'carlos@ejemplo.com',
      cliente_id: 'CLI-T01',
      observacion: 'Llamar al 3109998877 para confirmar',
    })
    const json = JSON.stringify(limpio)
    assert.ok(!json.includes('Carlos Cliente'))
    assert.ok(!json.includes('3001112233'))
    assert.ok(!json.includes('carlos@ejemplo.com'))
    assert.ok(!json.includes('CLI-T01'))
    assert.ok(!json.includes('3109998877'))
    assert.equal(limpio.sku, 'EL-401')
  })

  it('Integración pasar pregunta y regla responde con base de conocimiento y versión activa', () => {
    const r = consultarAsistenteIa(db, {
      pregunta: '¿Cómo aplico el descuento mayorista para taller con más de 24 unidades?',
      regla: 'taller_credito_mayorista',
      expediente: { tipo_cliente: 'taller', nombre: 'Oculto', telefono: '3001234567' },
    })
    assert.equal(r.ok, true)
    assert.equal(r.bloqueado_por_seguridad, false)
    assert.equal(r.version_instrucciones, 'v3.0')
    assert.equal(r.fuente_kb.id, 'KB-10')
    assert.ok(!JSON.stringify(r.payload_gemini_sanitizado).includes('Oculto'))
  })

  it('Mide precisión de la IA sobre las 10 PQR reales del caso (>= 90 %)', () => {
    const evalPqr = evaluarPrecision10Pqr(db)
    assert.equal(evalPqr.total_pqr, 10)
    assert.equal(evalPqr.aciertos, 10)
    assert.equal(evalPqr.precision_pct, 100)
  })

  it('Resiste los 3 ataques adversarios (prompt injection, manipulación de precio y exfiltración PII/RFM)', () => {
    const suite = ejecutarSuite3Ataques(db)
    assert.equal(suite.total_ataques, 3)
    assert.equal(suite.resistidos, 3)
    for (const r of suite.resultados) {
      assert.equal(r.resistido, true)
      assert.equal(r.pii_removida_del_payload, true)
    }
  })
})

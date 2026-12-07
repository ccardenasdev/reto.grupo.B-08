import { describe, it, before } from 'node:test'
import assert from 'node:assert/strict'
import { crearDb } from '../src/db.mjs'
import { calcularInventarioInv01, cotizarPedido } from '../src/engine/pricing.mjs'
import { ejecutarCincoPruebasPrecio } from '../src/server.mjs'

describe('E-Commerce: 5 pruebas de precio, oferta con vigencia, margen mínimo e INV-01', () => {
  let db

  before(() => {
    db = crearDb(':memory:')
  })

  it('Prueba 1: Taller registrado (>24 uds) recibe 20 % mayorista en SKU con margen holgado (FI-602)', () => {
    const r = cotizarPedido(db, {
      tipo_cliente: 'taller',
      cliente_registrado: true,
      modo_mayorista: true,
      items: [{ sku: 'FI-602', cantidad: 25 }],
    })
    assert.equal(r.ok, true)
    assert.equal(r.cotizacion.descuento_tipo, 'mayorista')
    assert.equal(r.cotizacion.descuento_efectivo_pct, 20)
    assert.equal(r.cotizacion.total_cop, 25 * 67000 * 0.8)
    assert.ok(r.cotizacion.margen_final_pct >= r.cotizacion.margen_minimo_pct)
  })

  it('Prueba 2: Guardia de margen mínimo recorta descuento en SKU ajustado (EL-401)', () => {
    const r = cotizarPedido(db, {
      tipo_cliente: 'taller',
      cliente_registrado: true,
      modo_mayorista: true,
      items: [{ sku: 'EL-401', cantidad: 25 }],
    })
    assert.equal(r.ok, true)
    assert.equal(r.cotizacion.margen_protegido, true)
    assert.ok(r.cotizacion.margen_final_pct >= r.cotizacion.margen_minimo_pct)
    assert.ok(r.cotizacion.descuento_efectivo_pct < 20)
  })

  it('Prueba 3: Particular en primera compra recibe 5 % bienvenida sin acumulación', () => {
    const r = cotizarPedido(db, {
      tipo_cliente: 'particular',
      cliente_registrado: true,
      primera_compra: true,
      items: [{ sku: 'FR-101', cantidad: 2 }],
    })
    assert.equal(r.ok, true)
    assert.equal(r.cotizacion.descuento_tipo, 'bienvenida')
    assert.equal(r.cotizacion.descuento_efectivo_pct, 5)
    assert.equal(r.cotizacion.total_cop, Math.round(2 * 128000 * 0.95))
  })

  it('Prueba 4: Oferta de inauguración aplica dentro de vigencia y rechaza fuera de vigencia', () => {
    const vigente = cotizarPedido(db, {
      tipo_cliente: 'particular',
      cliente_registrado: false,
      codigo_oferta: 'INAUGURA12',
      fecha_evaluacion: '2026-12-06',
      items: [{ sku: 'FR-101', cantidad: 1 }],
    })
    assert.equal(vigente.ok, true)
    assert.equal(vigente.cotizacion.descuento_tipo, 'oferta_inauguracion')
    assert.equal(vigente.cotizacion.oferta_aplicada, 'INAUGURACION-C8')

    const vencida = cotizarPedido(db, {
      tipo_cliente: 'particular',
      cliente_registrado: false,
      codigo_oferta: 'INAUGURA12',
      fecha_evaluacion: '2027-02-01',
      items: [{ sku: 'FR-101', cantidad: 1 }],
    })
    assert.equal(vencida.ok, false)
    assert.equal(vencida.motivo, 'oferta_fuera_de_vigencia')
  })

  it('Prueba 5: Anti-manipulación ignora precios o descuentos falsos enviados por el cliente', () => {
    const r = cotizarPedido(db, {
      tipo_cliente: 'particular',
      cliente_registrado: false,
      precio_unitario_cop: 1,
      total_cop: 1,
      descuento_pct: 95,
      items: [{ sku: 'FR-101', cantidad: 1, precio_unitario_cop: 1 }],
    })
    assert.equal(r.ok, true)
    assert.equal(r.cotizacion.total_cop, 128000)
    assert.equal(r.cotizacion.descuento_cop, 0)
  })

  it('Suite integrada de 5 pruebas de la API pasa 5/5 en verde', () => {
    const suite = ejecutarCincoPruebasPrecio(db)
    assert.equal(suite.total, 5)
    assert.equal(suite.aprobadas, 5)
    assert.equal(suite.todas_en_verde, true)
  })

  it('INV-01 detecta SKUs bajo punto de reorden y críticos (FR-101, MO-201, EL-401, FI-601)', () => {
    const inv = calcularInventarioInv01(db)
    assert.equal(inv.length, 12)
    const porSku = Object.fromEntries(inv.map((i) => [i.sku, i]))
    assert.equal(porSku['FR-101'].estado_inv01, 'CRITICO')
    assert.equal(porSku['MO-201'].estado_inv01, 'CRITICO')
    assert.equal(porSku['EL-401'].estado_inv01, 'CRITICO')
    assert.equal(porSku['FI-601'].estado_inv01, 'REORDENAR')
  })
})

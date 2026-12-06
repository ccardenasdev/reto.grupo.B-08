import { describe, it, before } from 'node:test'
import assert from 'node:assert/strict'
import { crearDb } from '../src/db.mjs'
import { createApp } from '../src/server.mjs'
import {
  consultarSeguimientoSupabase,
  crearSolicitudSupabase,
  sincronizarCatalogoSupabase,
} from '../src/engine/supabase.mjs'

describe('Integración con Supabase (nlbibcazosodmnlmiabr)', () => {
  let db

  before(() => {
    db = crearDb(':memory:')
  })

  it('Sincroniza catalogo_publico de Supabase hacia la BD local', async () => {
    const fakeFetch = async (url) => {
      assert.ok(url.includes('/rest/v1/catalogo_publico'))
      return new Response(
        JSON.stringify([
          {
            sku: 'FR-101',
            nombre: 'Pastillas de freno delanteras',
            categoria: 'Frenos',
            precio_cop: 132000,
            marca: 'Frenotec',
            referencia: 'FT-D1729',
            especificacion: 'Juego x4',
            garantia_meses: 6,
            compatibilidad_texto: 'Mazda 3',
            disponibilidad: 'Pocas unidades',
            requiere_asesor: false,
            compatibilidades: [{ marca: 'Mazda', modelo: '3' }],
          },
        ]),
        { status: 200, headers: { 'content-type': 'application/json' } },
      )
    }

    const r = await sincronizarCatalogoSupabase(db, { fetchFn: fakeFetch })
    assert.equal(r.ok, true)
    assert.equal(r.sincronizados, 1)
    const row = db.prepare("SELECT precio_cop, disponibilidad_supabase FROM productos WHERE sku = 'FR-101'").get()
    assert.equal(row.precio_cop, 132000)
    assert.equal(row.disponibilidad_supabase, 'Pocas unidades')
  })

  it('Envía solicitud a Edge Function crear-solicitud y consulta seguimiento', async () => {
    const fakeFetch = async (url, opts) => {
      if (url.endsWith('/functions/v1/crear-solicitud')) {
        const body = JSON.parse(opts.body)
        assert.equal(body.campana, 'WA-CMP01')
        assert.equal(body.autoriza_datos, true)
        assert.equal(body.version_aviso, 'v1-2026-11')
        return new Response(
          JSON.stringify({ codigo: 'SBTEST123456', total_cop: 132000, metodo_pago: 'contra_entrega' }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        )
      }
      if (url.endsWith('/functions/v1/consultar-seguimiento')) {
        return new Response(
          JSON.stringify({ estado: 'recibida', recibida_at: '2026-12-06T12:00:00Z', items: [{ producto: 'Pastillas', cantidad: 1 }] }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        )
      }
      return new Response('{}', { status: 404 })
    }

    const creada = await crearSolicitudSupabase(
      {
        nombre: 'Taller Prueba',
        telefono: '3001112233',
        vehiculo: 'Mazda 3 2018',
        tipo_cliente: 'taller',
        campana: 'WA-CMP01',
        items: [{ sku: 'FR-101', cantidad: 1 }],
      },
      { fetchFn: fakeFetch },
    )
    assert.equal(creada.ok, true)
    assert.equal(creada.datos.codigo, 'SBTEST123456')

    const seg = await consultarSeguimientoSupabase('SBTEST123456', '2233', { fetchFn: fakeFetch })
    assert.equal(seg.ok, true)
    assert.equal(seg.datos.estado, 'recibida')
  })

  it('Endpoints HTTP /api/health y /api/solicitudes integran sincronización Supabase', async () => {
    const fakeFetch = async () =>
      new Response(JSON.stringify({ codigo: 'SBHTTP999000', total_cop: 132000 }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })
    const app = createApp(db, { fetchFn: fakeFetch })
    await new Promise((r) => app.listen(0, '127.0.0.1', r))
    const { port } = app.address()
    try {
      const h = await fetch(`http://127.0.0.1:${port}/api/health`).then((r) => r.json())
      assert.equal(h.supabase.configurado, true)
      assert.equal(h.supabase.ref, 'nlbibcazosodmnlmiabr')

      const s = await fetch(`http://127.0.0.1:${port}/api/solicitudes`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          tipo_cliente: 'particular',
          campana: 'WA-CMP01',
          nombre: 'Cliente HTTP',
          telefono: '3005556677',
          vehiculo: 'Chevrolet Sail 2017',
          sincronizar_supabase: true,
          items: [{ sku: 'FR-101', cantidad: 1 }],
        }),
      }).then((r) => r.json())
      assert.equal(s.ok, true)
      assert.equal(s.solicitud.supabase_codigo, 'SBHTTP999000')
    } finally {
      app.close()
    }
  })
})

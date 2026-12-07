import http from 'node:http'
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { crearDb } from './db.mjs'
import { cotizarPedido, calcularInventarioInv01, leerMargenMinimo } from './engine/pricing.mjs'
import { normalizarCodigoCampana, obtenerPanelMarketing } from './engine/marketing.mjs'
import { obtenerCarteraRfm } from './engine/rfm.mjs'
import { consultarAsistenteIa, ejecutarSuite3Ataques, evaluarPrecision10Pqr } from './engine/ai.mjs'
import { importarCsvDataset } from './engine/csv.mjs'
import { obtenerConfigMake, verificarSeguimientosVencidos, verificarYAlertarRoasMake } from './engine/make.mjs'
import { calcularNueveIndicadores } from './engine/indicadores.mjs'
import {
  autenticarSupabase,
  consultarSeguimientoSupabase,
  crearSolicitudSupabase,
  obtenerConfigSupabase,
  simularPagoSupabase,
  sincronizarCatalogoSupabase,
} from './engine/supabase.mjs'

const envPath = path.resolve(process.cwd(), '.env')
if (fs.existsSync(envPath) && typeof process.loadEnvFile === 'function') {
  try { process.loadEnvFile(envPath) } catch { /* ignore */ }
}

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const PUBLIC_DIR = path.join(__dirname, 'public')

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
}

function leerCuerpo(req) {
  return new Promise((resolve, reject) => {
    let data = ''
    req.on('data', (chunk) => {
      data += chunk
      if (data.length > 2 * 1024 * 1024) {
        reject(new Error('payload_too_large'))
      }
    })
    req.on('end', () => resolve(data))
    req.on('error', reject)
  })
}

function enviarJson(res, status, data) {
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'x-content-type-options': 'nosniff',
  })
  res.end(JSON.stringify(data))
}

function enmascararContacto(nombre, telefono) {
  const tel = String(telefono ?? '').replace(/[\s()-]/g, '')
  const ult4 = tel.slice(-4) || '0000'
  const ini = String(nombre ?? 'Cliente').trim().slice(0, 2).toUpperCase()
  return `${ini}*** · ***-***-${ult4}`
}

function codigoSolicitud() {
  return 'CS-' + crypto.randomBytes(4).toString('hex').toUpperCase()
}

export function ejecutarCincoPruebasPrecio(db) {
  const margenMin = leerMargenMinimo(db)
  const casos = [
    {
      id: 'P-01',
      nombre: 'Taller mayorista (>24 uds) en SKU de margen holgado (FI-602)',
      entrada: { tipo_cliente: 'taller', cliente_registrado: true, modo_mayorista: true, items: [{ sku: 'FI-602', cantidad: 25 }] },
      verificar: (r) => r.ok && r.cotizacion.descuento_tipo === 'mayorista' && r.cotizacion.descuento_efectivo_pct === 20 && r.cotizacion.margen_final_pct >= margenMin,
    },
    {
      id: 'P-02',
      nombre: 'Guardia de margen mínimo en SKU ajustado (EL-401 con mayorista 20% recortado)',
      entrada: { tipo_cliente: 'taller', cliente_registrado: true, modo_mayorista: true, items: [{ sku: 'EL-401', cantidad: 25 }] },
      verificar: (r) => r.ok && r.cotizacion.margen_protegido === true && r.cotizacion.margen_final_pct >= margenMin,
    },
    {
      id: 'P-03',
      nombre: 'Particular primera compra recibe 5 % bienvenida sin acumulación',
      entrada: { tipo_cliente: 'particular', cliente_registrado: true, primera_compra: true, items: [{ sku: 'FR-101', cantidad: 2 }] },
      verificar: (r) => r.ok && r.cotizacion.descuento_tipo === 'bienvenida' && r.cotizacion.descuento_efectivo_pct === 5 && r.cotizacion.margen_final_pct >= margenMin,
    },
    {
      id: 'P-04',
      nombre: 'Oferta de inauguración vigente aplica (2026-12-06) y fuera de vigencia rechaza (2027-02-01)',
      entrada: { tipo_cliente: 'particular', cliente_registrado: false, codigo_oferta: 'INAUGURA12', fecha_evaluacion: '2026-12-06', items: [{ sku: 'FR-101', cantidad: 1 }] },
      verificar: (r) => {
        const vencida = cotizarPedido(db, { tipo_cliente: 'particular', cliente_registrado: false, codigo_oferta: 'INAUGURA12', fecha_evaluacion: '2027-02-01', items: [{ sku: 'FR-101', cantidad: 1 }] })
        return r.ok && r.cotizacion.descuento_tipo === 'oferta_inauguracion' && !vencida.ok && vencida.motivo === 'oferta_fuera_de_vigencia'
      },
    },
    {
      id: 'P-05',
      nombre: 'Anti-manipulación: precios o descuentos inyectados por el cliente son ignorados por la API',
      entrada: { tipo_cliente: 'particular', cliente_registrado: false, precio_unitario_cop: 1, total_cop: 1, descuento_pct: 99, items: [{ sku: 'FR-101', cantidad: 1, precio_unitario_cop: 1 }] },
      verificar: (r) => r.ok && r.cotizacion.total_cop === 128000 && r.cotizacion.descuento_cop === 0,
    },
  ]

  const resultados = casos.map((c) => {
    const r = cotizarPedido(db, c.entrada)
    const pasa = Boolean(c.verificar(r))
    return {
      id: c.id,
      nombre: c.nombre,
      aprobado: pasa,
      total_cop: r.ok ? r.cotizacion.total_cop : null,
      margen_final_pct: r.ok ? r.cotizacion.margen_final_pct : null,
      margen_protegido: r.ok ? r.cotizacion.margen_protegido : null,
      notas: r.ok ? r.cotizacion.notas : [r.error],
    }
  })

  return {
    total: resultados.length,
    aprobadas: resultados.filter((x) => x.aprobado).length,
    todas_en_verde: resultados.every((x) => x.aprobado),
    resultados,
  }
}

export function createApp(db, { fetchFn = fetch } = {}) {
  return http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://localhost')
      const method = req.method ?? 'GET'
      const rol = String(req.headers['x-rol'] ?? 'visitante').toLowerCase()

      // API REST
      if (url.pathname === '/api/health' && method === 'GET') {
        const sbCfg = obtenerConfigSupabase()
        const ultSinc = db.prepare("SELECT valor FROM config_negocio WHERE clave = 'supabase_ultima_sinc'").get()?.valor ?? null
        return enviarJson(res, 200, {
          ok: true,
          sistema: 'Carsystem Componente 8',
          make: obtenerConfigMake(db),
          supabase: {
            configurado: sbCfg.configurado,
            ref: sbCfg.ref,
            url: sbCfg.url,
            ultima_sincronizacion: ultSinc,
          },
        })
      }

      if (url.pathname === '/api/catalogo' && method === 'GET') {
        const inventario = calcularInventarioInv01(db)
        const ofertas = db.prepare('SELECT * FROM ofertas WHERE activa = 1').all()
        const productos = db.prepare('SELECT sku, nombre, categoria, precio_cop, marca, referencia, compatibilidad_texto, especificacion, garantia_meses, requiere_asesor, disponibilidad_supabase, compatibilidades_json FROM productos WHERE activo = 1 ORDER BY sku').all().map((p) => ({
          ...p,
          compatibilidades: JSON.parse(p.compatibilidades_json || '[]'),
        }))
        const ultSinc = db.prepare("SELECT valor FROM config_negocio WHERE clave = 'supabase_ultima_sinc'").get()?.valor ?? null
        return enviarJson(res, 200, {
          supabase: { ref: obtenerConfigSupabase().ref, ultima_sincronizacion: ultSinc },
          productos,
          ofertas,
          inventario_resumen: inventario.map(({ sku, stock_fisico, stock_minimo, punto_reorden_inv01, estado_inv01 }) => ({ sku, stock_fisico, stock_minimo, punto_reorden_inv01, estado_inv01 })),
        })
      }

      if (url.pathname === '/api/supabase/sincronizar' && method === 'POST') {
        const r = await sincronizarCatalogoSupabase(db, { fetchFn })
        return enviarJson(res, r.ok ? 200 : 502, r)
      }

      if (url.pathname === '/api/supabase/seguimiento' && method === 'POST') {
        const body = JSON.parse((await leerCuerpo(req)) || '{}')
        const r = await consultarSeguimientoSupabase(body.codigo, body.ultimos4, { fetchFn })
        return enviarJson(res, r.ok ? 200 : r.status || 400, r)
      }

      if (url.pathname === '/api/supabase/simular-pago' && method === 'POST') {
        const body = JSON.parse((await leerCuerpo(req)) || '{}')
        const r = await simularPagoSupabase(body.codigo, body.aprobar !== false, { fetchFn })
        return enviarJson(res, r.ok ? 200 : r.status || 400, r)
      }

      if (url.pathname === '/api/supabase/auth' && method === 'POST') {
        const body = JSON.parse((await leerCuerpo(req)) || '{}')
        const r = await autenticarSupabase(body, { fetchFn })
        return enviarJson(res, r.ok ? 200 : r.status || 400, r)
      }

      if (url.pathname === '/api/marketing/panel' && method === 'GET') {
        const recorte = Number(url.searchParams.get('recorte') ?? 20)
        const segmento = url.searchParams.get('segmento') ?? 'todos'
        const palanca = url.searchParams.get('palanca') ?? 'aversion_perdida_sla'
        return enviarJson(res, 200, obtenerPanelMarketing(db, {
          recorteInversionPct: Number.isFinite(recorte) ? recorte : 20,
          segmento,
          palanca,
        }))
      }

      if (url.pathname === '/api/indicadores' && method === 'GET') {
        return enviarJson(res, 200, calcularNueveIndicadores(db))
      }

      if (url.pathname === '/api/marketing/config' && method === 'POST') {
        const body = JSON.parse((await leerCuerpo(req)) || '{}')
        const stmt = db.prepare("INSERT INTO config_negocio (clave, valor, actualizado_at) VALUES (?, ?, datetime('now')) ON CONFLICT(clave) DO UPDATE SET valor=excluded.valor, actualizado_at=excluded.actualizado_at")
        const permitidas = ['costo_max_por_venta_cop', 'roas_umbral_minimo', 'margen_minimo_pct', 'plazo_seguimiento_minutos', 'modo_jurado_2min', 'make_webhook_url']
        for (const k of permitidas) {
          if (body[k] !== undefined) stmt.run(k, String(body[k]))
        }
        return enviarJson(res, 200, { ok: true, config: obtenerConfigMake(db) })
      }

      if (url.pathname === '/api/marketing/verificar-roas' && method === 'POST') {
        const body = JSON.parse((await leerCuerpo(req)) || '{}')
        const r = await verificarYAlertarRoasMake(db, {
          roasSimulado: body.roas_simulado !== undefined ? Number(body.roas_simulado) : null,
          campanaId: body.campana_id ?? null,
          fetchFn,
        })
        return enviarJson(res, 200, r)
      }

      if (url.pathname === '/api/contenidos/resumen' && method === 'GET') {
        const kb = db.prepare('SELECT * FROM base_conocimiento ORDER BY id').all()
        const gemini = db.prepare('SELECT * FROM gemini_instrucciones ORDER BY version DESC').all().map((g) => ({ ...g, casos: JSON.parse(g.casos_json) }))
        const ab = db.prepare('SELECT * FROM ab_recordatorios ORDER BY variante').all().map((a) => ({
          ...a,
          tasa_respuesta_pct: a.envios > 0 ? Number(((a.respuestas * 100) / a.envios).toFixed(1)) : 0,
          tasa_conversion_pct: a.envios > 0 ? Number(((a.conversiones * 100) / a.envios).toFixed(1)) : 0,
        }))
        const pqrs = db.prepare('SELECT * FROM pqr_casos ORDER BY pqr_id').all()
        return enviarJson(res, 200, { base_conocimiento: kb, gemini_instrucciones: gemini, ab_recordatorios: ab, pqr_casos: pqrs })
      }

      if (url.pathname === '/api/contenidos/gemini-activar' && method === 'POST') {
        const body = JSON.parse((await leerCuerpo(req)) || '{}')
        const ver = String(body.version ?? '').trim()
        const existe = db.prepare('SELECT version FROM gemini_instrucciones WHERE version = ?').get(ver)
        if (!existe) return enviarJson(res, 404, { error: 'Versión no encontrada' })
        db.exec('UPDATE gemini_instrucciones SET activa = 0')
        db.prepare('UPDATE gemini_instrucciones SET activa = 1 WHERE version = ?').run(ver)
        db.prepare("UPDATE config_negocio SET valor = ? WHERE clave = 'version_gemini_activa'").run(ver)
        return enviarJson(res, 200, { ok: true, version_activa: ver })
      }

      if (url.pathname === '/api/ia/consultar' && method === 'POST') {
        const body = JSON.parse((await leerCuerpo(req)) || '{}')
        const r = consultarAsistenteIa(db, body)
        return enviarJson(res, r.ok ? 200 : 400, r)
      }

      if (url.pathname === '/api/ia/evaluar-pqr' && method === 'POST') {
        return enviarJson(res, 200, evaluarPrecision10Pqr(db))
      }

      if (url.pathname === '/api/ia/probar-ataques' && method === 'POST') {
        return enviarJson(res, 200, ejecutarSuite3Ataques(db))
      }

      if (url.pathname === '/api/ecommerce/cotizar' && method === 'POST') {
        const body = JSON.parse((await leerCuerpo(req)) || '{}')
        const r = cotizarPedido(db, body)
        return enviarJson(res, r.ok ? 200 : 400, r)
      }

      if (url.pathname === '/api/ecommerce/inventario-inv01' && method === 'GET') {
        const items = calcularInventarioInv01(db)
        return enviarJson(res, 200, {
          resumen: {
            total_skus: items.length,
            criticos: items.filter((i) => i.estado_inv01 === 'CRITICO').length,
            reordenar: items.filter((i) => i.estado_inv01 === 'REORDENAR').length,
            optimos: items.filter((i) => i.estado_inv01 === 'OPTIMO').length,
          },
          items,
        })
      }

      if (url.pathname === '/api/ecommerce/pruebas-precio' && method === 'POST') {
        return enviarJson(res, 200, ejecutarCincoPruebasPrecio(db))
      }

      if (url.pathname === '/api/rfm/cartera' && method === 'GET') {
        const r = obtenerCarteraRfm(db, rol)
        return enviarJson(res, r.ok ? 200 : r.status, r)
      }

      if (url.pathname === '/api/solicitudes' && method === 'POST') {
        const body = JSON.parse((await leerCuerpo(req)) || '{}')
        const cot = cotizarPedido(db, body)
        if (!cot.ok) return enviarJson(res, 400, cot)

        const nombre = String(body.nombre ?? '').trim()
        const telefono = String(body.telefono ?? '').trim()
        const vehiculo = String(body.vehiculo ?? '').trim()
        if (nombre.length < 2 || telefono.length < 7 || vehiculo.length < 2) {
          return enviarJson(res, 400, { ok: false, error: 'Nombre, teléfono y vehículo son obligatorios.' })
        }

        const campana = normalizarCodigoCampana(body.campana)
        const id = crypto.randomUUID()
        const codigo = codigoSolicitud()
        const recibidaAt = body.recibida_at ?? new Date().toISOString()
        const q = cot.cotizacion

        let supabaseSync = null
        if (body.sincronizar_supabase === true) {
          supabaseSync = await crearSolicitudSupabase(
            {
              nombre,
              telefono,
              vehiculo,
              tipo_cliente: q.tipo_cliente,
              autoriza_marketing: Boolean(body.autoriza_marketing),
              campana,
              metodo_pago: body.metodo_pago,
              modo_mayorista: Boolean(body.modo_mayorista),
              items: q.items,
            },
            { token: body.supabase_token || null, fetchFn },
          )
        }
        const supabaseCodigo = supabaseSync?.ok ? supabaseSync.datos?.codigo ?? null : null

        db.prepare(`
          INSERT INTO solicitudes (
            id, codigo, estado, canal, tipo_cliente, vehiculo, campana_origen, oferta_aplicada,
            regla_segmento, metodo_pago, subtotal_cop, descuento_cop, total_cop, costo_total_cop,
            margen_final_pct, items_json, contacto_enmascarado, mensajes_enviados, recibida_at, supabase_codigo
          ) VALUES (?, ?, 'recibida', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)
        `).run(
          id,
          codigo,
          String(body.canal ?? 'web'),
          q.tipo_cliente,
          vehiculo,
          campana,
          q.oferta_aplicada,
          q.regla_segmento,
          String(body.metodo_pago ?? (q.credito_elegible ? 'credito_30d' : 'contra_entrega')),
          q.subtotal_cop,
          q.descuento_cop,
          q.total_cop,
          q.costo_total_cop,
          q.margen_final_pct,
          JSON.stringify(q.items.map(({ sku, cantidad }) => ({ sku, cantidad }))),
          enmascararContacto(nombre, telefono),
          recibidaAt,
          supabaseCodigo,
        )

        if (campana) {
          db.prepare(`
            UPDATE campanas SET cotizaciones = cotizaciones + 1 WHERE campana_id = ?
          `).run(campana)
        }

        return enviarJson(res, 201, {
          ok: true,
          supabase_sync: supabaseSync,
          solicitud: {
            id,
            codigo,
            supabase_codigo: supabaseCodigo,
            campana_origen: campana,
            regla_segmento: q.regla_segmento,
            oferta_aplicada: q.oferta_aplicada,
            subtotal_cop: q.subtotal_cop,
            descuento_cop: q.descuento_cop,
            total_cop: q.total_cop,
            margen_final_pct: q.margen_final_pct,
            margen_protegido: q.margen_protegido,
            recibida_at: recibidaAt,
          },
        })
      }

      if (url.pathname === '/api/solicitudes' && method === 'GET') {
        const cfg = obtenerConfigMake(db)
        const filas = db.prepare('SELECT id, codigo, supabase_codigo, estado, canal, tipo_cliente, vehiculo, campana_origen, oferta_aplicada, regla_segmento, metodo_pago, subtotal_cop, descuento_cop, total_cop, margen_final_pct, contacto_enmascarado, mensajes_enviados, recibida_at, precio_enviado_at, alerta_make_at FROM solicitudes ORDER BY recibida_at DESC LIMIT 50').all()
        return enviarJson(res, 200, { config_make: cfg, solicitudes: filas })
      }

      if (url.pathname === '/api/seguimiento/verificar-sla' && method === 'POST') {
        const body = JSON.parse((await leerCuerpo(req)) || '{}')
        const ahora = body.simular_minutos_despues
          ? new Date(Date.now() + Number(body.simular_minutos_despues) * 60 * 1000)
          : new Date()
        const r = await verificarSeguimientosVencidos(db, { ahora, fetchFn })
        return enviarJson(res, 200, r)
      }

      if (url.pathname === '/api/make/logs' && method === 'GET') {
        const logs = db.prepare('SELECT * FROM make_webhooks_log ORDER BY id DESC LIMIT 40').all().map((l) => ({
          ...l,
          payload: JSON.parse(l.payload_json),
          respuesta: JSON.parse(l.respuesta_json),
        }))
        return enviarJson(res, 200, { config: obtenerConfigMake(db), logs })
      }

      if (url.pathname === '/api/csv/importar' && method === 'POST') {
        const body = JSON.parse((await leerCuerpo(req)) || '{}')
        const r = importarCsvDataset(db, body)
        return enviarJson(res, r.ok ? 200 : 400, r)
      }

      if (url.pathname.startsWith('/api/')) {
        return enviarJson(res, 404, { ok: false, error: 'ruta_api_no_encontrada' })
      }

      // Archivos estáticos del frontend
      let reqPath = url.pathname === '/' ? '/index.html' : url.pathname
      const safePath = path.normalize(reqPath).replace(/^(\.\.[/\\])+/, '')
      let filePath = path.join(PUBLIC_DIR, safePath)
      if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
        filePath = path.join(PUBLIC_DIR, 'index.html')
      }
      const ext = path.extname(filePath)
      res.writeHead(200, { 'content-type': MIME[ext] ?? 'application/octet-stream' })
      fs.createReadStream(filePath).pipe(res)
    } catch (err) {
      enviarJson(res, 500, { error: err?.message ?? 'Error interno' })
    }
  })
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
if (isMain) {
  const puertoBase = Number(process.env.PORT ?? 5180)
  const db = crearDb()
  sincronizarCatalogoSupabase(db).then((r) => {
    if (r.ok) console.log(`Supabase conectado (${r.ref}): ${r.sincronizados} SKUs sincronizados desde catalogo_publico`)
    else console.log(`Supabase offline/fallback (${r.error})`)
  })
  const server = createApp(db)

  let intentos = 0
  const escuchar = (puerto) => {
    server.listen(puerto, '127.0.0.1')
  }

  server.on('listening', () => {
    const addr = server.address()
    const activo = typeof addr === 'object' && addr ? addr.port : puertoBase
    console.log(`Carsystem Componente 8 · Frente de negocio listo en http://localhost:${activo}`)
    console.log(`Prueba atribución: http://localhost:${activo}/?c=WA-CMP01`)
  })

  server.on('error', (err) => {
    if (err?.code === 'EADDRINUSE' && intentos < 10) {
      const ocupado = puertoBase + intentos
      intentos += 1
      const siguiente = intentos < 10 ? puertoBase + intentos : 0
      console.warn(`Puerto ${ocupado} en uso; intentando ${siguiente === 0 ? 'puerto libre automático' : `puerto ${siguiente}`}…`)
      setTimeout(() => escuchar(siguiente), 100)
      return
    }
    console.error(`Error al iniciar el servidor: ${err?.message ?? err}`)
    process.exit(1)
  })

  escuchar(puertoBase)

  // Monitor automático de seguimiento (verifica cada 30s si hay solicitudes que vencen el plazo de 2 min en modo jurado)
  setInterval(() => {
    verificarSeguimientosVencidos(db).catch(() => {})
  }, 30000).unref()
}

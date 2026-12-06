export const VERSION_AVISO_SUPABASE = 'v1-2026-11'

export function obtenerConfigSupabase() {
  const url = (process.env.VITE_SUPABASE_URL || 'https://nlbibcazosodmnlmiabr.supabase.co').replace(/\/+$/, '')
  const anonKey =
    process.env.VITE_SUPABASE_ANON_KEY ||
    'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im5sYmliY2F6b3NvZG1ubG1pYWJyIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTQxNTE3NDEsImV4cCI6MjEwOTcyNzc0MX0.y0M98NchRmUt6kgwmkfpCd9vZPKBLvCvG9JgGof1_bw'
  return {
    url,
    anonKey,
    ref: url.replace(/^https?:\/\//, '').split('.')[0] || 'supabase',
    configurado: Boolean(url && anonKey),
  }
}

function headersSupabase(anonKey, token = null) {
  return {
    apikey: anonKey,
    Authorization: `Bearer ${token || anonKey}`,
    'content-type': 'application/json',
  }
}

/**
 * Consulta la vista pública `catalogo_publico` de Supabase y sincroniza precios,
 * compatibilidad y disponibilidad en tiempo real en la tabla local.
 */
export async function sincronizarCatalogoSupabase(db, { fetchFn = fetch } = {}) {
  const { url, anonKey, ref } = obtenerConfigSupabase()
  try {
    const res = await fetchFn(
      `${url}/rest/v1/catalogo_publico?select=sku,nombre,categoria,precio_cop,marca,referencia,especificacion,garantia_meses,compatibilidad_texto,disponibilidad,fecha_conteo,requiere_asesor,compatibilidades&order=sku`,
      { headers: { apikey: anonKey, Authorization: `Bearer ${anonKey}` } },
    )
    if (!res.ok) {
      return { ok: false, ref, status: res.status, error: `HTTP ${res.status} desde Supabase` }
    }
    const productos = await res.json()
    if (!Array.isArray(productos) || productos.length === 0) {
      return { ok: false, ref, status: 200, error: 'Catálogo vacío en Supabase' }
    }

    const upd = db.prepare(`
      UPDATE productos
      SET nombre = ?, categoria = ?, precio_cop = ?, marca = ?, referencia = ?,
          compatibilidad_texto = ?, especificacion = ?, garantia_meses = ?,
          requiere_asesor = ?, disponibilidad_supabase = ?, compatibilidades_json = ?
      WHERE sku = ?
    `)
    const ins = db.prepare(`
      INSERT INTO productos (
        sku, nombre, categoria, precio_cop, costo_promedio_cop, marca, referencia,
        compatibilidad_texto, especificacion, garantia_meses, proveedor, ubicacion,
        stock_registrado, stock_fisico, stock_minimo, tiempo_reposicion_dias,
        unidades_vendidas_jul_sep, requiere_asesor, disponibilidad_supabase, compatibilidades_json
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Proveedor Supabase', 'Por asignar', 10, 10, 5, 7, 0, ?, ?, ?)
    `)

    let actualizados = 0
    for (const p of productos) {
      const compatJson = JSON.stringify(p.compatibilidades ?? [])
      const reqAsesor = p.requiere_asesor ? 1 : 0
      const r = upd.run(
        p.nombre,
        p.categoria,
        Number(p.precio_cop),
        p.marca,
        p.referencia,
        p.compatibilidad_texto,
        p.especificacion,
        Number(p.garantia_meses ?? 6),
        reqAsesor,
        p.disponibilidad || 'Disponible',
        compatJson,
        p.sku,
      )
      if (r.changes === 0) {
        ins.run(
          p.sku,
          p.nombre,
          p.categoria,
          Number(p.precio_cop),
          Math.round(Number(p.precio_cop) * 0.65),
          p.marca,
          p.referencia,
          p.compatibilidad_texto,
          p.especificacion,
          Number(p.garantia_meses ?? 6),
          reqAsesor,
          p.disponibilidad || 'Disponible',
          compatJson,
        )
      }
      actualizados++
    }

    db.prepare(
      "INSERT INTO config_negocio (clave, valor, actualizado_at) VALUES ('supabase_ultima_sinc', ?, datetime('now')) ON CONFLICT(clave) DO UPDATE SET valor=excluded.valor, actualizado_at=excluded.actualizado_at",
    ).run(new Date().toISOString())

    return { ok: true, ref, url, sincronizados: actualizados, productos }
  } catch (err) {
    return { ok: false, ref, error: err?.message ?? 'Error de conexión con Supabase' }
  }
}

/**
 * Envía una solicitud real a la Edge Function `crear-solicitud` de Supabase.
 * Conserva el código de campaña (`campana: ?c=WA-CMP01`) y las reglas del proyecto base.
 */
export async function crearSolicitudSupabase(entrada, { token = null, fetchFn = fetch } = {}) {
  const { url, anonKey } = obtenerConfigSupabase()
  const payload = {
    nombre: String(entrada.nombre ?? '').trim(),
    telefono: String(entrada.telefono ?? '').replace(/[\s()-]/g, ''),
    vehiculo: String(entrada.vehiculo ?? '').trim(),
    tipo_cliente: entrada.tipo_cliente,
    autoriza_datos: true,
    autoriza_marketing: Boolean(entrada.autoriza_marketing),
    version_aviso: VERSION_AVISO_SUPABASE,
    campana: entrada.campana || null,
    metodo_pago: entrada.metodo_pago === 'pago_simulado' ? 'pago_simulado' : 'contra_entrega',
    modo_mayorista: Boolean(entrada.modo_mayorista),
    items: (entrada.items ?? []).map((i) => ({ sku: i.sku, cantidad: Number(i.cantidad) })),
    sitio_web: '',
  }

  try {
    const res = await fetchFn(`${url}/functions/v1/crear-solicitud`, {
      method: 'POST',
      headers: headersSupabase(anonKey, token),
      body: JSON.stringify(payload),
    })
    const data = await res.json().catch(() => ({}))
    if (!res.ok) {
      return { ok: false, status: res.status, error: data.error || `Supabase HTTP ${res.status}`, data }
    }
    return { ok: true, status: res.status, datos: data }
  } catch (err) {
    return { ok: false, status: 502, error: err?.message ?? 'Error al conectar con Edge Function crear-solicitud' }
  }
}

export async function consultarSeguimientoSupabase(codigo, ultimos4, { fetchFn = fetch } = {}) {
  const { url, anonKey } = obtenerConfigSupabase()
  try {
    const res = await fetchFn(`${url}/functions/v1/consultar-seguimiento`, {
      method: 'POST',
      headers: headersSupabase(anonKey),
      body: JSON.stringify({ codigo: String(codigo ?? '').trim(), ultimos4: String(ultimos4 ?? '').trim() }),
    })
    const data = await res.json().catch(() => ({}))
    return res.ok ? { ok: true, status: res.status, datos: data } : { ok: false, status: res.status, error: data.error || 'No encontrado' }
  } catch (err) {
    return { ok: false, status: 502, error: err?.message ?? 'Error al consultar seguimiento en Supabase' }
  }
}

export async function simularPagoSupabase(codigo, aprobar = true, { fetchFn = fetch } = {}) {
  const { url, anonKey } = obtenerConfigSupabase()
  try {
    const res = await fetchFn(`${url}/functions/v1/simular-pago`, {
      method: 'POST',
      headers: headersSupabase(anonKey),
      body: JSON.stringify({ codigo: String(codigo ?? '').trim(), aprobar: Boolean(aprobar) }),
    })
    const data = await res.json().catch(() => ({}))
    return res.ok ? { ok: true, status: res.status, datos: data } : { ok: false, status: res.status, error: data.error || 'No se pudo procesar pago simulado' }
  } catch (err) {
    return { ok: false, status: 502, error: err?.message ?? 'Error al simular pago en Supabase' }
  }
}

export async function autenticarSupabase({ accion, email, password, token = null }, { fetchFn = fetch } = {}) {
  const { url, anonKey } = obtenerConfigSupabase()
  try {
    if (accion === 'login') {
      const res = await fetchFn(`${url}/auth/v1/token?grant_type=password`, {
        method: 'POST',
        headers: { apikey: anonKey, 'content-type': 'application/json' },
        body: JSON.stringify({ email, password }),
      })
      const data = await res.json().catch(() => ({}))
      return res.ok ? { ok: true, datos: data } : { ok: false, status: res.status, error: data.msg || data.error_description || 'Credenciales inválidas' }
    }
    if (accion === 'signup') {
      const res = await fetchFn(`${url}/auth/v1/signup`, {
        method: 'POST',
        headers: { apikey: anonKey, 'content-type': 'application/json' },
        body: JSON.stringify({ email, password }),
      })
      const data = await res.json().catch(() => ({}))
      return res.ok ? { ok: true, datos: data } : { ok: false, status: res.status, error: data.msg || data.error_description || 'No se pudo registrar' }
    }
    if (accion === 'user' && token) {
      const res = await fetchFn(`${url}/auth/v1/user`, {
        headers: headersSupabase(anonKey, token),
      })
      const data = await res.json().catch(() => ({}))
      return res.ok ? { ok: true, datos: data } : { ok: false, status: res.status, error: 'Sesión inválida' }
    }
    return { ok: false, status: 400, error: 'Acción de auth no válida' }
  } catch (err) {
    return { ok: false, status: 502, error: err?.message ?? 'Error de autenticación Supabase' }
  }
}

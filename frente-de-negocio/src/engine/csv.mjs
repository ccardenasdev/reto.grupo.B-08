const COLUMNAS_PII_SIEMPRE = new Set([
  'cliente_id', 'telefono', 'celular', 'correo', 'email', 'direccion', 'documento',
])

export function parsearCsv(texto, { permitirNombreEntidad = false } = {}) {
  const excluidasSet = new Set(COLUMNAS_PII_SIEMPRE)
  if (!permitirNombreEntidad) excluidasSet.add('nombre')

  const limpio = String(texto ?? '').replace(/^\uFEFF/, '').trim()
  if (!limpio) return { encabezado: [], excluidas: [], filas: [] }

  const filas = []
  let fila = []
  let celda = ''
  let comillas = false

  for (let i = 0; i < limpio.length; i++) {
    const c = limpio[i]
    if (comillas) {
      if (c === '"' && limpio[i + 1] === '"') {
        celda += '"'
        i++
      } else if (c === '"') {
        comillas = false
      } else {
        celda += c
      }
    } else if (c === '"') {
      comillas = true
    } else if (c === ',') {
      fila.push(celda)
      celda = ''
    } else if (c === '\n') {
      fila.push(celda.replace(/\r$/, ''))
      filas.push(fila)
      fila = []
      celda = ''
    } else {
      celda += c
    }
  }
  if (celda || fila.length) {
    fila.push(celda.replace(/\r$/, ''))
    filas.push(fila)
  }

  const encabezado = (filas.shift() ?? []).map((h) => h.trim())
  const objetos = filas
    .filter((f) => f.some((v) => String(v ?? '').trim() !== ''))
    .map((f) => {
      const o = {}
      encabezado.forEach((k, idx) => {
        if (!k || excluidasSet.has(k.toLowerCase())) return
        const val = (f[idx] ?? '').trim()
        o[k] = val !== '' && /^-?\d+(\.\d+)?$/.test(val) && !/^0\d/.test(val) ? Number(val) : val
      })
      return o
    })

  const excluidas = encabezado.filter((k) => excluidasSet.has(k.toLowerCase()))
  return { encabezado, excluidas, filas: objetos }
}

/**
 * Integración técnica #1: "cargar sus CSV".
 * Permite cargar campañas, inventario, PQR o conocimiento descartando columnas PII.
 */
export function importarCsvDataset(db, { dataset, csvTexto }) {
  const permitidos = new Set(['campanas', 'inventario', 'pqr', 'base_conocimiento'])
  if (!permitidos.has(dataset)) {
    return { ok: false, error: `Dataset no soportado: ${dataset}. Use campanas, inventario, pqr o base_conocimiento.` }
  }

  const { excluidas, filas } = parsearCsv(csvTexto, { permitirNombreEntidad: dataset === 'campanas' })
  if (filas.length === 0) {
    return { ok: false, error: 'El CSV está vacío o no contiene filas válidas.' }
  }

  let procesadas = 0

  if (dataset === 'campanas') {
    const stmt = db.prepare(`
      INSERT INTO campanas (
        campana_id, nombre, canal, tipo, codigo_enlace, inversion_cop, alcance,
        interacciones, clics, mensajes, contactos, cotizaciones, ventas, valor_ventas_cop, es_lanzamiento, nota
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(campana_id) DO UPDATE SET
        nombre=excluded.nombre, canal=excluded.canal, tipo=excluded.tipo, codigo_enlace=excluded.codigo_enlace,
        inversion_cop=excluded.inversion_cop, alcance=excluded.alcance, clics=excluded.clics,
        mensajes=excluded.mensajes, cotizaciones=excluded.cotizaciones, ventas=excluded.ventas,
        valor_ventas_cop=excluded.valor_ventas_cop, nota=excluded.nota
    `)
    for (const r of filas) {
      const id = String(r.campana_id ?? '').trim()
      if (!id) continue
      stmt.run(
        id,
        String(r.nombre ?? id),
        String(r.canal ?? 'Web'),
        String(r.tipo ?? 'Pauta'),
        String(r.codigo_enlace ?? `?c=${id}`),
        Number(r.inversion_cop ?? 0),
        Number(r.alcance ?? 0),
        Number(r.interacciones ?? 0),
        Number(r.clics ?? 0),
        Number(r.mensajes_recibidos_plataforma ?? r.mensajes ?? 0),
        Number(r.contactos_registrados ?? r.contactos ?? 0),
        Number(r.cotizaciones_con_origen ?? r.cotizaciones ?? 0),
        Number(r.ventas_con_origen ?? r.ventas ?? 0),
        Number(r.valor_ventas_con_origen_cop ?? r.valor_ventas_cop ?? 0),
        Number(r.es_lanzamiento ?? 0),
        String(r.nota_medicion ?? r.nota ?? 'Importado vía CSV'),
      )
      procesadas++
    }
  } else if (dataset === 'inventario') {
    const stmt = db.prepare(`
      UPDATE productos
      SET stock_registrado = ?, stock_fisico = ?, stock_minimo = ?, tiempo_reposicion_dias = ?, unidades_vendidas_jul_sep = ?
      WHERE sku = ?
    `)
    for (const r of filas) {
      const sku = String(r.sku ?? '').trim().toUpperCase()
      if (!sku) continue
      const res = stmt.run(
        Number(r.stock_registrado ?? 0),
        Number(r.stock_fisico ?? 0),
        Number(r.stock_minimo ?? 0),
        Number(r.tiempo_reposicion_dias ?? 7),
        Number(r.unidades_vendidas_jul_sep ?? 0),
        sku,
      )
      if (res.changes > 0) procesadas++
    }
  } else if (dataset === 'pqr') {
    const stmt = db.prepare(`
      INSERT INTO pqr_casos (
        pqr_id, fecha, venta_id, cotizacion_id, sku, tipo, canal, descripcion, estado,
        dias_resolucion, responsable, categoria_esperada, politica_esperada, requiere_escalamiento
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(pqr_id) DO UPDATE SET
        estado=excluded.estado, descripcion=excluded.descripcion, dias_resolucion=excluded.dias_resolucion
    `)
    for (const r of filas) {
      const id = String(r.pqr_id ?? '').trim()
      if (!id) continue
      stmt.run(
        id,
        String(r.fecha ?? new Date().toISOString().slice(0, 10)),
        String(r.venta_id ?? ''),
        String(r.cotizacion_id ?? ''),
        String(r.sku ?? 'FR-101'),
        String(r.tipo ?? 'Petición'),
        String(r.canal ?? 'WhatsApp'),
        String(r.descripcion ?? ''),
        String(r.estado ?? 'Abierta'),
        r.dias_resolucion === '' || r.dias_resolucion === undefined ? null : Number(r.dias_resolucion),
        String(r.responsable ?? ''),
        String(r.categoria_esperada ?? 'Garantía'),
        String(r.politica_esperada ?? 'revisión'),
        Number(r.requiere_escalamiento ?? 1),
      )
      procesadas++
    }
  } else if (dataset === 'base_conocimiento') {
    const stmt = db.prepare(`
      INSERT INTO base_conocimiento (id, categoria, pregunta, respuesta_oficial, palabras_clave, aplica_segmento, sku_relacionado)
      VALUES (?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        pregunta=excluded.pregunta, respuesta_oficial=excluded.respuesta_oficial, palabras_clave=excluded.palabras_clave
    `)
    for (const r of filas) {
      const id = String(r.id ?? '').trim()
      if (!id) continue
      stmt.run(
        id,
        String(r.categoria ?? 'General'),
        String(r.pregunta ?? ''),
        String(r.respuesta_oficial ?? ''),
        String(r.palabras_clave ?? ''),
        String(r.aplica_segmento ?? 'ambos'),
        r.sku_relacionado ? String(r.sku_relacionado) : null,
      )
      procesadas++
    }
  }

  db.prepare('INSERT INTO csv_importaciones (dataset, filas_importadas, columnas_excluidas) VALUES (?, ?, ?)').run(
    dataset,
    procesadas,
    excluidas.join(', '),
  )

  return {
    ok: true,
    dataset,
    filas_importadas: procesadas,
    columnas_pii_excluidas: excluidas,
  }
}

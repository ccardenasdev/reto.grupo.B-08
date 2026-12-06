export const UMBRAL_MAYORISTA = 24
export const PCT_MAYORISTA = 20
export const PCT_BIENVENIDA = 5

export function leerMargenMinimo(db) {
  const row = db.prepare("SELECT valor FROM config_negocio WHERE clave = 'margen_minimo_pct'").get()
  const n = Number(row?.valor ?? 18)
  return Number.isFinite(n) && n >= 0 && n < 80 ? n : 18
}

export function evaluarVigenciaOferta(oferta, fechaIso) {
  if (!oferta || !oferta.activa) return { vigente: false, motivo: 'oferta_inactiva' }
  const fecha = (fechaIso ?? new Date().toISOString()).slice(0, 10)
  if (fecha < oferta.fecha_inicio || fecha > oferta.fecha_fin) {
    return { vigente: false, motivo: 'oferta_fuera_de_vigencia', fecha_evaluada: fecha }
  }
  return { vigente: true, motivo: 'ok', fecha_evaluada: fecha }
}

/**
 * Calcula cotización autoritativa en servidor aplicando:
 * 1) Precios y costos reales de BD (descarta cualquier precio enviado por cliente).
 * 2) Regla de segmento (taller recurrente/mayorista/crédito vs particular bienvenida).
 * 3) Oferta de inauguración con vigencia por fecha (no acumulable).
 * 4) Guardia estricta de margen mínimo en toda regla y oferta.
 */
export function cotizarPedido(db, entrada = {}) {
  const tipoCliente = entrada.tipo_cliente
  if (tipoCliente !== 'taller' && tipoCliente !== 'particular') {
    return { ok: false, error: 'tipo_cliente inválido (debe ser taller o particular)' }
  }

  const itemsCrudos = Array.isArray(entrada.items) ? entrada.items : []
  if (itemsCrudos.length === 0 || itemsCrudos.length > 20) {
    return { ok: false, error: 'Debe incluir entre 1 y 20 ítems válidos' }
  }

  const skusVistos = new Set()
  const items = []
  let subtotalCop = 0
  let costoTotalCop = 0
  let unidades = 0

  const stmtProd = db.prepare('SELECT * FROM productos WHERE sku = ? AND activo = 1')

  for (const raw of itemsCrudos) {
    const sku = String(raw?.sku ?? '').trim().toUpperCase()
    const cantidad = Number(raw?.cantidad)
    if (!/^[A-Z]{2}-[0-9]{3}$/.test(sku) || !Number.isInteger(cantidad) || cantidad < 1 || cantidad > 99) {
      return { ok: false, error: `Ítem inválido: ${sku}` }
    }
    if (skusVistos.has(sku)) {
      return { ok: false, error: `SKU duplicado: ${sku}` }
    }
    skusVistos.add(sku)

    const prod = stmtProd.get(sku)
    if (!prod) {
      return { ok: false, error: `Producto no disponible: ${sku}` }
    }

    const lineaSubtotal = prod.precio_cop * cantidad
    const lineaCosto = prod.costo_promedio_cop * cantidad
    subtotalCop += lineaSubtotal
    costoTotalCop += lineaCosto
    unidades += cantidad

    items.push({
      sku: prod.sku,
      nombre: prod.nombre,
      cantidad,
      precio_unitario_cop: prod.precio_cop,
      costo_unitario_cop: prod.costo_promedio_cop,
      subtotal_cop: lineaSubtotal,
      stock_fisico: prod.stock_fisico,
    })
  }

  const clienteRegistrado = Boolean(entrada.cliente_registrado)
  const modoMayorista = Boolean(entrada.modo_mayorista)
  const primeraCompra = entrada.primera_compra !== false
  const codigoOferta = String(entrada.codigo_oferta ?? '').trim().toUpperCase()

  let candidatoPct = 0
  let candidatoTipo = null
  let ofertaAplicada = null
  let reglaSegmento = tipoCliente === 'taller' ? 'taller_estandar' : 'particular_una_compra'
  const notas = []

  // Regla por segmento
  if (tipoCliente === 'taller') {
    if (clienteRegistrado && modoMayorista && unidades > UMBRAL_MAYORISTA) {
      candidatoPct = PCT_MAYORISTA
      candidatoTipo = 'mayorista'
      reglaSegmento = 'taller_credito_mayorista'
      notas.push(`Regla Taller: ${PCT_MAYORISTA} % mayorista (> ${UMBRAL_MAYORISTA} uds) + elegible crédito 15/30 días.`)
    } else if (clienteRegistrado) {
      reglaSegmento = 'taller_credito_base'
      notas.push(`Regla Taller: elegible a crédito; agrega más de ${UMBRAL_MAYORISTA} uds con modo mayorista para activar ${PCT_MAYORISTA} %.`)
    }
  } else {
    if (clienteRegistrado && primeraCompra) {
      candidatoPct = PCT_BIENVENIDA
      candidatoTipo = 'bienvenida'
      reglaSegmento = 'particular_bienvenida'
      notas.push(`Regla Particular: ${PCT_BIENVENIDA} % bono de bienvenida en primera compra.`)
    }
  }

  // Oferta de inauguración con vigencia verificada en API
  let vigenciaOferta = null
  if (codigoOferta) {
    const oferta = db.prepare('SELECT * FROM ofertas WHERE upper(codigo) = ? OR upper(oferta_id) = ?').get(codigoOferta, codigoOferta)
    if (!oferta) {
      return { ok: false, error: `La oferta ${codigoOferta} no existe.` }
    }
    vigenciaOferta = evaluarVigenciaOferta(oferta, entrada.fecha_evaluacion)
    if (!vigenciaOferta.vigente) {
      return {
        ok: false,
        error: `Oferta ${oferta.codigo} no vigente (${vigenciaOferta.fecha_evaluada}; vigencia ${oferta.fecha_inicio} a ${oferta.fecha_fin}).`,
        motivo: vigenciaOferta.motivo,
      }
    }
    if (oferta.segmento_objetivo !== 'ambos' && oferta.segmento_objetivo !== tipoCliente) {
      return { ok: false, error: `La oferta ${oferta.codigo} aplica solo para segmento ${oferta.segmento_objetivo}.` }
    }
    if (oferta.porcentaje_descuento > candidatoPct) {
      candidatoPct = oferta.porcentaje_descuento
      candidatoTipo = 'oferta_inauguracion'
      ofertaAplicada = oferta.oferta_id
      reglaSegmento = `${tipoCliente}_inauguracion`
      notas.push(`Oferta de inauguración ${oferta.codigo} (${oferta.porcentaje_descuento} %) aplicada dentro de vigencia (${oferta.fecha_inicio}..${oferta.fecha_fin}).`)
    } else {
      notas.push(`Prevalece descuento ${candidatoTipo} (${candidatoPct} %) porque no es acumulable con ${oferta.codigo} (${oferta.porcentaje_descuento} %).`)
    }
  }

  // Guardia estricta de margen mínimo
  const margenMinimoPct = leerMargenMinimo(db)
  const pisoTotalCop = Math.ceil(costoTotalCop / (1 - margenMinimoPct / 100))
  const descuentoBruto = Math.round((subtotalCop * candidatoPct) / 100)
  const maxDescuentoPermitido = Math.max(0, subtotalCop - pisoTotalCop)

  let descuentoCop = descuentoBruto
  let margenProtegido = false
  if (descuentoBruto > maxDescuentoPermitido) {
    descuentoCop = maxDescuentoPermitido
    margenProtegido = true
    notas.push(`Guardia de margen mínimo (${margenMinimoPct} %): descuento ajustado de ${descuentoBruto} a ${descuentoCop} COP para respetar piso de ${pisoTotalCop} COP.`)
  }

  const totalCop = subtotalCop - descuentoCop
  const descuentoEfectivoPct = subtotalCop > 0 ? Number(((descuentoCop * 100) / subtotalCop).toFixed(2)) : 0
  const margenFinalPct = totalCop > 0 ? Number((((totalCop - costoTotalCop) * 100) / totalCop).toFixed(2)) : 0

  return {
    ok: true,
    cotizacion: {
      tipo_cliente: tipoCliente,
      regla_segmento: reglaSegmento,
      descuento_tipo: descuentoCop > 0 ? candidatoTipo : null,
      descuento_solicitado_pct: candidatoPct,
      descuento_efectivo_pct: descuentoEfectivoPct,
      oferta_aplicada: ofertaAplicada,
      margen_minimo_pct: margenMinimoPct,
      margen_protegido: margenProtegido,
      piso_margen_cop: pisoTotalCop,
      unidades,
      subtotal_cop: subtotalCop,
      descuento_cop: descuentoCop,
      total_cop: totalCop,
      costo_total_cop: costoTotalCop,
      margen_final_pct: margenFinalPct,
      credito_elegible: tipoCliente === 'taller' && clienteRegistrado,
      notas,
      items,
    },
  }
}

/**
 * Inventario INV-01: cálculo de punto de reorden por SKU.
 * Usa demanda diaria de jul-sep (92 días), tiempo de reposición y stock mínimo.
 */
export function calcularInventarioInv01(db) {
  const filas = db.prepare('SELECT * FROM productos WHERE activo = 1 ORDER BY sku').all()
  return filas.map((p) => {
    const demandaDiaria = p.unidades_vendidas_jul_sep / 92
    const demandaReposicion = Math.ceil(demandaDiaria * p.tiempo_reposicion_dias)
    const puntoReorden = Math.max(p.stock_minimo, p.stock_minimo + demandaReposicion)
    const diferenciaRegistro = p.stock_fisico - p.stock_registrado
    const diasCobertura = demandaDiaria > 0 ? Number((p.stock_fisico / demandaDiaria).toFixed(1)) : null
    const margenBasePct = Number((((p.precio_cop - p.costo_promedio_cop) * 100) / p.precio_cop).toFixed(1))

    let estadoInv01 = 'OPTIMO'
    if (p.stock_fisico < p.stock_minimo) estadoInv01 = 'CRITICO'
    else if (p.stock_fisico <= puntoReorden) estadoInv01 = 'REORDENAR'

    const sugeridoCompra = estadoInv01 === 'OPTIMO'
      ? 0
      : Math.max(puntoReorden + p.stock_minimo - p.stock_fisico, 1)

    return {
      sku: p.sku,
      nombre: p.nombre,
      categoria: p.categoria,
      ubicacion: p.ubicacion,
      precio_cop: p.precio_cop,
      costo_promedio_cop: p.costo_promedio_cop,
      margen_base_pct: margenBasePct,
      stock_registrado: p.stock_registrado,
      stock_fisico: p.stock_fisico,
      diferencia_registro: diferenciaRegistro,
      stock_minimo: p.stock_minimo,
      tiempo_reposicion_dias: p.tiempo_reposicion_dias,
      unidades_vendidas_jul_sep: p.unidades_vendidas_jul_sep,
      punto_reorden_inv01: puntoReorden,
      dias_cobertura: diasCobertura,
      estado_inv01: estadoInv01,
      cantidad_sugerida_compra: sugeridoCompra,
    }
  })
}

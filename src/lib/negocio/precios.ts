// Port de frente-de-negocio/src/engine/pricing.mjs y de sus 5 pruebas de precio.
// En el panel es un simulador para gerencia y dueño: precios y costos salen siempre de la base
// (negocio_datos) y cualquier precio que venga en la entrada se ignora.
import { hoyColombia, type DatosNegocio, type Oferta } from './tipos'

export const UMBRAL_MAYORISTA = 24
export const PCT_MAYORISTA = 20
export const PCT_BIENVENIDA = 5

export function margenMinimo(datos: DatosNegocio): number {
  const n = Number(datos.config.margen_minimo_pct)
  return Number.isFinite(n) && n >= 0 && n < 80 ? n : 18
}

export function evaluarVigenciaOferta(oferta: Oferta | undefined, fechaIso?: string) {
  if (!oferta || !oferta.activa) return { vigente: false, motivo: 'oferta_inactiva' as const }
  const fecha = (fechaIso || hoyColombia()).slice(0, 10)
  if (fecha < oferta.fecha_inicio || fecha > oferta.fecha_fin) {
    return { vigente: false, motivo: 'oferta_fuera_de_vigencia' as const, fecha_evaluada: fecha }
  }
  return { vigente: true, motivo: 'ok' as const, fecha_evaluada: fecha }
}

export type EntradaCotizacion = {
  tipo_cliente?: string
  items?: { sku?: string; cantidad?: number; [extra: string]: unknown }[]
  cliente_registrado?: boolean
  modo_mayorista?: boolean
  primera_compra?: boolean
  codigo_oferta?: string
  fecha_evaluacion?: string
  [extra: string]: unknown
}

export type ItemCotizado = {
  sku: string
  nombre: string
  cantidad: number
  precio_unitario_cop: number
  costo_unitario_cop: number
  subtotal_cop: number
  stock_fisico: number
}

export type Cotizacion = {
  tipo_cliente: 'taller' | 'particular'
  regla_segmento: string
  descuento_tipo: string | null
  descuento_solicitado_pct: number
  descuento_efectivo_pct: number
  oferta_aplicada: string | null
  margen_minimo_pct: number
  margen_protegido: boolean
  piso_margen_cop: number
  unidades: number
  subtotal_cop: number
  descuento_cop: number
  total_cop: number
  costo_total_cop: number
  margen_final_pct: number
  credito_elegible: boolean
  notas: string[]
  items: ItemCotizado[]
}

export type ResultadoCotizacion =
  | { ok: true; cotizacion: Cotizacion }
  | { ok: false; error: string; motivo?: string }

export function cotizarPedido(datos: DatosNegocio, entrada: EntradaCotizacion = {}): ResultadoCotizacion {
  const tipoCliente = entrada.tipo_cliente
  if (tipoCliente !== 'taller' && tipoCliente !== 'particular') {
    return { ok: false, error: 'tipo_cliente inválido (debe ser taller o particular)' }
  }

  const itemsCrudos = Array.isArray(entrada.items) ? entrada.items : []
  if (itemsCrudos.length === 0 || itemsCrudos.length > 20) {
    return { ok: false, error: 'Debe incluir entre 1 y 20 ítems válidos' }
  }

  const skusVistos = new Set<string>()
  const items: ItemCotizado[] = []
  let subtotalCop = 0
  let costoTotalCop = 0
  let unidades = 0

  for (const raw of itemsCrudos) {
    const sku = String(raw?.sku ?? '').trim().toUpperCase()
    const cantidad = Number(raw?.cantidad)
    if (!/^[A-Z]{2}-[0-9]{3}$/.test(sku) || !Number.isInteger(cantidad) || cantidad < 1 || cantidad > 99) {
      return { ok: false, error: `Ítem inválido: ${sku}` }
    }
    if (skusVistos.has(sku)) return { ok: false, error: `SKU duplicado: ${sku}` }
    skusVistos.add(sku)

    const prod = datos.productos.find((p) => p.sku === sku)
    if (!prod) return { ok: false, error: `Producto no disponible: ${sku}` }

    const lineaSubtotal = prod.precio_cop * cantidad
    subtotalCop += lineaSubtotal
    costoTotalCop += prod.costo_promedio_cop * cantidad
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
  let candidatoTipo: string | null = null
  let ofertaAplicada: string | null = null
  let reglaSegmento = tipoCliente === 'taller' ? 'taller_estandar' : 'particular_una_compra'
  const notas: string[] = []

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
  } else if (clienteRegistrado && primeraCompra) {
    candidatoPct = PCT_BIENVENIDA
    candidatoTipo = 'bienvenida'
    reglaSegmento = 'particular_bienvenida'
    notas.push(`Regla Particular: ${PCT_BIENVENIDA} % bono de bienvenida en primera compra.`)
  }

  if (codigoOferta) {
    const oferta = datos.ofertas.find((o) => o.codigo.toUpperCase() === codigoOferta || o.oferta_id.toUpperCase() === codigoOferta)
    if (!oferta) return { ok: false, error: `La oferta ${codigoOferta} no existe.` }
    const vigencia = evaluarVigenciaOferta(oferta, entrada.fecha_evaluacion)
    if (!vigencia.vigente) {
      return {
        ok: false,
        error: `Oferta ${oferta.codigo} no vigente (${vigencia.fecha_evaluada}; vigencia ${oferta.fecha_inicio} a ${oferta.fecha_fin}).`,
        motivo: vigencia.motivo,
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
  const margenMinimoPct = margenMinimo(datos)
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
  return {
    ok: true,
    cotizacion: {
      tipo_cliente: tipoCliente,
      regla_segmento: reglaSegmento,
      descuento_tipo: descuentoCop > 0 ? candidatoTipo : null,
      descuento_solicitado_pct: candidatoPct,
      descuento_efectivo_pct: subtotalCop > 0 ? Number(((descuentoCop * 100) / subtotalCop).toFixed(2)) : 0,
      oferta_aplicada: ofertaAplicada,
      margen_minimo_pct: margenMinimoPct,
      margen_protegido: margenProtegido,
      piso_margen_cop: pisoTotalCop,
      unidades,
      subtotal_cop: subtotalCop,
      descuento_cop: descuentoCop,
      total_cop: totalCop,
      costo_total_cop: costoTotalCop,
      margen_final_pct: totalCop > 0 ? Number((((totalCop - costoTotalCop) * 100) / totalCop).toFixed(2)) : 0,
      credito_elegible: tipoCliente === 'taller' && clienteRegistrado,
      notas,
      items,
    },
  }
}

export type EstadoInv01 = 'OPTIMO' | 'REORDENAR' | 'CRITICO'

export type FilaInv01 = {
  sku: string
  nombre: string
  categoria: string
  ubicacion: string
  precio_cop: number
  costo_promedio_cop: number
  margen_base_pct: number
  stock_registrado: number | null
  stock_fisico: number
  diferencia_registro: number | null
  stock_minimo: number
  tiempo_reposicion_dias: number
  unidades_vendidas_jul_sep: number
  punto_reorden_inv01: number
  dias_cobertura: number | null
  estado_inv01: EstadoInv01
  cantidad_sugerida_compra: number
}

/** INV-01: punto de reorden por SKU con la demanda diaria de jul–sep (92 días). */
export function inventarioInv01(datos: DatosNegocio): FilaInv01[] {
  return [...datos.productos].sort((a, b) => a.sku.localeCompare(b.sku)).map((p) => {
    const demandaDiaria = p.unidades_vendidas_jul_sep / 92
    const demandaReposicion = Math.ceil(demandaDiaria * p.tiempo_reposicion_dias)
    const puntoReorden = Math.max(p.stock_minimo, p.stock_minimo + demandaReposicion)

    let estado: EstadoInv01 = 'OPTIMO'
    if (p.stock_fisico < p.stock_minimo) estado = 'CRITICO'
    else if (p.stock_fisico <= puntoReorden) estado = 'REORDENAR'

    return {
      sku: p.sku,
      nombre: p.nombre,
      categoria: p.categoria,
      ubicacion: p.ubicacion,
      precio_cop: p.precio_cop,
      costo_promedio_cop: p.costo_promedio_cop,
      margen_base_pct: Number((((p.precio_cop - p.costo_promedio_cop) * 100) / p.precio_cop).toFixed(1)),
      stock_registrado: p.stock_registrado,
      stock_fisico: p.stock_fisico,
      diferencia_registro: p.stock_registrado === null ? null : p.stock_fisico - p.stock_registrado,
      stock_minimo: p.stock_minimo,
      tiempo_reposicion_dias: p.tiempo_reposicion_dias,
      unidades_vendidas_jul_sep: p.unidades_vendidas_jul_sep,
      punto_reorden_inv01: puntoReorden,
      dias_cobertura: demandaDiaria > 0 ? Number((p.stock_fisico / demandaDiaria).toFixed(1)) : null,
      estado_inv01: estado,
      cantidad_sugerida_compra: estado === 'OPTIMO' ? 0 : Math.max(puntoReorden + p.stock_minimo - p.stock_fisico, 1),
    }
  })
}

export type ResultadoPruebaPrecio = {
  id: string
  nombre: string
  aprobado: boolean
  total_cop: number | null
  margen_final_pct: number | null
  margen_protegido: boolean | null
  notas: string[]
}

/** Integración #4: los casos de precio del negocio convertidos en pruebas automáticas. */
export function cincoPruebasPrecio(datos: DatosNegocio) {
  const margenMin = margenMinimo(datos)
  const precioFr101 = datos.productos.find((p) => p.sku === 'FR-101')?.precio_cop
  const casos: { id: string; nombre: string; entrada: EntradaCotizacion; verificar: (r: ResultadoCotizacion) => boolean }[] = [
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
      verificar: (r) => r.ok && r.cotizacion.margen_protegido && r.cotizacion.margen_final_pct >= margenMin,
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
        const vencida = cotizarPedido(datos, { tipo_cliente: 'particular', cliente_registrado: false, codigo_oferta: 'INAUGURA12', fecha_evaluacion: '2027-02-01', items: [{ sku: 'FR-101', cantidad: 1 }] })
        return r.ok && r.cotizacion.descuento_tipo === 'oferta_inauguracion' && !vencida.ok && vencida.motivo === 'oferta_fuera_de_vigencia'
      },
    },
    {
      id: 'P-05',
      nombre: 'Anti-manipulación: precios o descuentos inyectados por el cliente son ignorados por la API',
      entrada: { tipo_cliente: 'particular', cliente_registrado: false, precio_unitario_cop: 1, total_cop: 1, descuento_pct: 99, items: [{ sku: 'FR-101', cantidad: 1, precio_unitario_cop: 1 }] },
      verificar: (r) => r.ok && r.cotizacion.total_cop === precioFr101 && r.cotizacion.descuento_cop === 0,
    },
  ]

  const resultados: ResultadoPruebaPrecio[] = casos.map((c) => {
    const r = cotizarPedido(datos, c.entrada)
    return {
      id: c.id,
      nombre: c.nombre,
      aprobado: Boolean(c.verificar(r)),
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

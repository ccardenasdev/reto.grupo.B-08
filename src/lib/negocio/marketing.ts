// Port de frente-de-negocio/src/engine/marketing.mjs: ROAS, costo por venta, embudo, escenario de recorte
// y análisis de gatillos psicológicos. Mismas fórmulas; los datos llegan ya leídos de negocio_datos().
import type { Campana, DatosNegocio, Segmento } from './tipos'

export type Palanca = {
  id: string
  nombre: string
  factor_conversion: number
  sesgo: string
  descripcion: string
}

export const PALANCAS: Record<string, Palanca> = {
  ninguna: {
    id: 'ninguna',
    nombre: 'Sin palanca extra (solo recorte presupuestal)',
    factor_conversion: 1,
    sesgo: 'Control base',
    descripcion: 'Ajuste puramente financiero sin intervenir copys, tiempos de respuesta ni oferta.',
  },
  aversion_perdida_sla: {
    id: 'aversion_perdida_sla',
    nombre: 'Aversión a la pérdida + SLA ≤ 4 h (Make 2 min)',
    factor_conversion: 1.24,
    sesgo: 'Aversión a la pérdida y urgencia ética',
    descripcion: 'En línea base, cotizar en ≤ 4 h logra 77 % de cierre frente a 28 % cuando supera 4 h. Activar alerta Make reduce el abandono por espera.',
  },
  dolor_especifico: {
    id: 'dolor_especifico',
    nombre: 'Dolor inmediato + Saliencia atencional en pauta',
    factor_conversion: 1.32,
    sesgo: 'Saliencia atencional / Efecto Zeigarnik',
    descripcion: 'Reemplazar anuncios genéricos ("Tenemos repuestos") por síntomas reales ("¿No prende en la mañana?", "¿Ruidos al frenar?") multiplica CTR y DMs.',
  },
  anclaje_vigencia: {
    id: 'anclaje_vigencia',
    nombre: 'Anclaje de precio + Escasez temporal (INAUGURA12)',
    factor_conversion: 1.18,
    sesgo: 'Efecto anclaje + Principio de escasez',
    descripcion: 'Mostrar precio tachado + ahorro protegido (12 % lanzamiento o 20 % mayorista >24 uds) acelera la decisión en particulares y talleres.',
  },
  friccion_cero: {
    id: 'friccion_cero',
    nombre: 'Fricción cero + Atribución directa (?c=WA-CMP01)',
    factor_conversion: 1.28,
    sesgo: 'Fluidez cognitiva / Menor carga mental',
    descripcion: 'Eliminar saltos rotos entre anuncio y WhatsApp prellenado con SKU y código de campaña preserva la intención de compra caliente.',
  },
}

export type PerfilPsicologico = {
  segmento: Segmento
  titulo: string
  motivacion_central: string
  sesgos_activos: string[]
  barreras_mentales: string[]
  gatillo_ganador: string
  campanas_clave: string[]
}

export const PERFILES: Record<Segmento, PerfilPsicologico> = {
  taller: {
    segmento: 'taller',
    titulo: 'Taller Mecánico (Recurrente y a Crédito)',
    motivacion_central: 'Continuidad operativa: cada hora con un carro detenido en elevador cuesta dinero y reputación.',
    sesgos_activos: [
      'Aversión a la pérdida de tiempo (necesita stock físico confirmado ya)',
      'Efecto anclaje B2B (20 % mayorista > 24 uds y cupo a crédito 15/30 días)',
      'Confianza por autoridad técnica (referencia fabricante exacta y garantía)',
    ],
    barreras_mentales: [
      'Incertidumbre sobre inventario real vs hoja desactualizada',
      'Demora en respuesta (>4 horas hace que compre al competidor)',
      'Incumplimiento de ruta mañana/tarde (caso PQR-06)',
    ],
    gatillo_ganador: 'Stock verificado + Crédito 15/30d + Ruta prioritaria mañana/tarde',
    campanas_clave: ['CMP-03', 'WA-CMP01', 'WA-LANZ01'],
  },
  particular: {
    segmento: 'particular',
    titulo: 'Cliente Particular (Una Compra)',
    motivacion_central: 'Seguridad familiar y tranquilidad: miedo a vararse o comprar un repuesto incompatible.',
    sesgos_activos: [
      'Aversión al riesgo de error (compatibilidad verificada por asesor)',
      'Escasez temporal y recompensa inmediata (12 % INAUGURA12 o 5 % bienvenida)',
      'Transparencia total (conocer domicilio e IVA antes de despachar)',
    ],
    barreras_mentales: [
      'Miedo a que la pieza no le sirva al conector/año de su carro',
      'Desconfianza por costos ocultos de domicilio (caso PQR-03)',
      'Fricción alta al pedirle llenar formularios largos sin orientación',
    ],
    gatillo_ganador: 'Diagnóstico visual + Garantía 3–12 meses + Enlace directo ?c=WA-LANZ01',
    campanas_clave: ['CMP-01', 'CMP-02', 'WA-LANZ01', 'WA-CMP01'],
  },
}

export type MetricasCampana = Campana & {
  costo_por_venta_cop: number
  roas: number | null
  ctr_pct: number
  tasa_cierre_pct: number
}

const fijo = (n: number, d: number) => Number(n.toFixed(d))

export function calcularMetricasCampana(c: Campana, factorInversion = 1, factorPalanca = 1): MetricasCampana {
  const inversion = Math.round(c.inversion_cop * factorInversion)
  // Elasticidad conservadora: al recortar pauta ineficiente el alcance cae menos que el gasto
  // y la palanca psicológica mejora la conversión del embudo.
  const factorVolumen = c.inversion_cop > 0 && factorInversion < 1 ? 1 - (1 - factorInversion) * 0.6 : factorInversion
  const escala = c.inversion_cop > 0 ? factorVolumen : 1
  const alcance = Math.round(c.alcance * escala)
  const clics = Math.round(c.clics * escala)
  const mensajes = Math.round(c.mensajes * escala)
  const cotizaciones = Math.max(
    c.cotizaciones > 0 ? 1 : 0,
    Math.round(c.cotizaciones * (c.inversion_cop > 0 ? factorVolumen * Math.min(1.15, factorPalanca) : 1)),
  )
  const multVentas = c.inversion_cop > 0 ? factorVolumen * factorPalanca : 1
  const ventas = Math.max(c.ventas > 0 ? 1 : 0, Math.round(c.ventas * multVentas))
  const valorVentas = Math.round(c.valor_ventas_cop * multVentas)

  const costoPorVenta = inversion > 0 && ventas > 0 ? Math.round(inversion / ventas) : inversion > 0 ? inversion : 0
  const roas = inversion > 0 ? fijo(valorVentas / inversion, 2) : null
  const ctrPct = alcance > 0 ? fijo((clics * 100) / alcance, 2) : 0
  const tasaCierrePct = cotizaciones > 0 ? fijo((ventas * 100) / cotizaciones, 1) : 0

  return {
    ...c,
    inversion_cop: inversion,
    alcance,
    clics,
    mensajes,
    cotizaciones,
    ventas,
    valor_ventas_cop: valorVentas,
    costo_por_venta_cop: costoPorVenta,
    roas,
    ctr_pct: ctrPct,
    tasa_cierre_pct: tasaCierrePct,
  }
}

export type Embudo = {
  alcance: number
  clics: number
  mensajes: number
  cotizaciones: number
  ventas: number
  valor_ventas_cop: number
}

export type RendimientoGatillo = {
  gatillo: string
  piezas: number
  alcance: number
  interacciones: number
  clics: number
  mensajes: number
  ejemplo: string
  alcance_promedio: number
  er_pct: number
  ctr_pct: number
  dms_por_mil: number
}

export type EtapaFriccion = {
  etapa: string
  conversion_pct: number
  diagnostico_psicologico: string
  antidoto: string
}

function analizarPsicologia(datos: DatosNegocio, embudo: Embudo, segmento: string) {
  const posts = segmento === 'taller' || segmento === 'particular'
    ? datos.publicaciones.filter((p) => p.segmento_objetivo === segmento || p.segmento_objetivo === 'ambos')
    : datos.publicaciones

  const grupos = new Map<string, Omit<RendimientoGatillo, 'alcance_promedio' | 'er_pct' | 'ctr_pct' | 'dms_por_mil'>>()
  for (const p of posts) {
    if (!grupos.has(p.gatillo_psicologico)) {
      grupos.set(p.gatillo_psicologico, {
        gatillo: p.gatillo_psicologico, piezas: 0, alcance: 0, interacciones: 0, clics: 0, mensajes: 0, ejemplo: p.texto,
      })
    }
    const g = grupos.get(p.gatillo_psicologico)!
    g.piezas += 1
    g.alcance += p.alcance
    g.interacciones += p.interacciones
    g.clics += p.clics_enlace
    g.mensajes += p.mensajes_directos
  }

  const rendimiento_por_gatillo: RendimientoGatillo[] = [...grupos.values()]
    .map((g) => ({
      ...g,
      alcance_promedio: Math.round(g.alcance / g.piezas),
      er_pct: g.alcance > 0 ? fijo((g.interacciones * 100) / g.alcance, 2) : 0,
      ctr_pct: g.alcance > 0 ? fijo((g.clics * 100) / g.alcance, 2) : 0,
      dms_por_mil: g.alcance > 0 ? fijo((g.mensajes * 1000) / g.alcance, 2) : 0,
    }))
    .sort((a, b) => b.alcance_promedio - a.alcance_promedio)

  const etapas_friccion: EtapaFriccion[] = [
    {
      etapa: '1. Alcance → Clic',
      conversion_pct: embudo.alcance > 0 ? fijo((embudo.clics * 100) / embudo.alcance, 2) : 0,
      diagnostico_psicologico: 'Ceguera al banner ante avisos genéricos ("Tenemos repuestos"). Los síntomas específicos multiplican hasta 10x el alcance.',
      antidoto: 'Saliencia atencional: abrir con síntoma/dolor real del conductor o urgencia del taller.',
    },
    {
      etapa: '2. Clic → Mensaje',
      conversion_pct: embudo.clics > 0 ? fijo((embudo.mensajes * 100) / embudo.clics, 1) : 0,
      diagnostico_psicologico: 'Carga cognitiva: si el usuario cae en un chat vacío sin referencia de repuesto, abandona.',
      antidoto: 'Fluidez cognitiva: enlace directo ?c=WA-CMP01 / ?c=WA-LANZ01 con SKU precargado.',
    },
    {
      etapa: '3. Mensaje → Cotización',
      conversion_pct: embudo.mensajes > 0 ? fijo((embudo.cotizaciones * 100) / embudo.mensajes, 1) : 0,
      diagnostico_psicologico: 'Fricción por incertidumbre: dudas de compatibilidad o miedo a costos ocultos de envío.',
      antidoto: 'Certidumbre + transparencia: ficha con año/motor, garantía y domicilio informado antes.',
    },
    {
      etapa: '4. Cotización → Venta',
      conversion_pct: embudo.cotizaciones > 0 ? fijo((embudo.ventas * 100) / embudo.cotizaciones, 1) : 0,
      diagnostico_psicologico: 'Enfriamiento emocional y sesgo de presente: >4 h de espera cae de 77 % a 28 % de cierre.',
      antidoto: 'SLA Make (2 min jurado / 2 h prod) + Variante B (máx. 2 mensajes) + anclaje INAUGURA12.',
    },
  ]

  return {
    perfiles: PERFILES,
    palancas: Object.values(PALANCAS),
    etapas_friccion,
    rendimiento_por_gatillo,
    total_publicaciones_analizadas: posts.length,
    insight_sla_cierre: { cierre_hasta_4h_pct: 77, cierre_mas_4h_pct: 28 },
  }
}

export type CampanaPanel = MetricasCampana & {
  solicitudes_mvp: number
  valor_mvp_cop: number
  supera_costo_max: boolean
  roas_bajo_umbral: boolean
  escenario_recorte: MetricasCampana
}

export type OpcionesMarketing = { recorteInversionPct?: number; segmento?: string; palanca?: string }

export function panelMarketing(
  datos: DatosNegocio,
  { recorteInversionPct = 0, segmento = 'todos', palanca = 'aversion_perdida_sla' }: OpcionesMarketing = {},
) {
  const costoMaxVenta = datos.config.costo_max_por_venta_cop
  const roasUmbral = datos.config.roas_umbral_minimo
  const factor = Math.max(0.1, Math.min(1, 1 - recorteInversionPct / 100))
  const palancaObj = PALANCAS[palanca] ?? PALANCAS.ninguna

  const filtradas = segmento === 'taller' || segmento === 'particular'
    ? datos.campanas.filter((c) => PERFILES[segmento].campanas_clave.includes(c.campana_id))
    : datos.campanas

  const campanas: CampanaPanel[] = filtradas.map((c) => {
    const extra = datos.atribucion[c.campana_id] ?? { n: 0, total_cop: 0 }
    const base = calcularMetricasCampana(c, 1, 1)
    const simulado = calcularMetricasCampana(c, factor, palancaObj.factor_conversion)
    return {
      ...base,
      solicitudes_mvp: extra.n,
      valor_mvp_cop: extra.total_cop,
      supera_costo_max: base.inversion_cop > 0 && base.costo_por_venta_cop > costoMaxVenta,
      roas_bajo_umbral: base.roas !== null && base.roas < roasUmbral,
      escenario_recorte: simulado,
    }
  })

  const pagas = campanas.filter((c) => c.inversion_cop > 0)
  const suma = (f: (c: CampanaPanel) => number) => pagas.reduce((s, c) => s + f(c), 0)
  const totInvBase = suma((c) => c.inversion_cop)
  const totVentasBase = suma((c) => c.ventas)
  const totValorBase = suma((c) => c.valor_ventas_cop)
  const totInvSim = suma((c) => c.escenario_recorte.inversion_cop)
  const totVentasSim = suma((c) => c.escenario_recorte.ventas)
  const totValorSim = suma((c) => c.escenario_recorte.valor_ventas_cop)

  const embudo: Embudo = {
    alcance: campanas.reduce((s, c) => s + c.alcance, 0),
    clics: campanas.reduce((s, c) => s + c.clics, 0),
    mensajes: campanas.reduce((s, c) => s + c.mensajes, 0),
    cotizaciones: campanas.reduce((s, c) => s + c.cotizaciones, 0),
    ventas: campanas.reduce((s, c) => s + c.ventas, 0),
    valor_ventas_cop: campanas.reduce((s, c) => s + c.valor_ventas_cop, 0),
  }

  return {
    segmento_activo: segmento,
    palanca_activa: palancaObj,
    umbrales: {
      costo_max_por_venta_cop: costoMaxVenta,
      roas_umbral_minimo: roasUmbral,
      recorte_simulacion_pct: recorteInversionPct,
    },
    resumen_pauta: {
      campanas_con_roas: pagas.length,
      inversion_total_cop: totInvBase,
      ventas_pauta: totVentasBase,
      valor_ventas_pauta_cop: totValorBase,
      costo_por_venta_global_cop: totVentasBase > 0 ? Math.round(totInvBase / totVentasBase) : 0,
      roas_global: totInvBase > 0 ? fijo(totValorBase / totInvBase, 2) : 0,
    },
    simulacion_recorte: {
      recorte_pct: recorteInversionPct,
      palanca: palancaObj.nombre,
      inversion_total_cop: totInvSim,
      ahorro_inversion_cop: totInvBase - totInvSim,
      ventas_proyectadas: totVentasSim,
      valor_ventas_proyectado_cop: totValorSim,
      costo_por_venta_cop: totVentasSim > 0 ? Math.round(totInvSim / totVentasSim) : 0,
      roas_proyectado: totInvSim > 0 ? fijo(totValorSim / totInvSim, 2) : 0,
    },
    alertas_roas: campanas.filter((c) => c.roas_bajo_umbral).map((c) => ({
      campana_id: c.campana_id,
      nombre: c.nombre,
      roas: c.roas,
      umbral: roasUmbral,
      costo_por_venta_cop: c.costo_por_venta_cop,
    })),
    embudo,
    psicologia_consumidor: analizarPsicologia(datos, embudo, segmento),
    campanas,
  }
}

export type PanelMarketing = ReturnType<typeof panelMarketing>

const PALANCAS_PSICOLOGICAS = {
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

const PERFILES_PSICOLOGICOS = {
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

export function calcularMetricasCampana(c, factorInversion = 1, factorPalanca = 1) {
  const inversion = Math.round(c.inversion_cop * factorInversion)
  // Modelo de elasticidad conservadora al reducir inversión:
  // Al recortar pauta ineficiente, alcance cae menos que el gasto y la palanca psicológica mejora la conversión del embudo.
  const factorVolumen = c.inversion_cop > 0 && factorInversion < 1 ? 1 - (1 - factorInversion) * 0.6 : factorInversion
  const alcance = Math.round(c.alcance * (c.inversion_cop > 0 ? factorVolumen : 1))
  const clics = Math.round(c.clics * (c.inversion_cop > 0 ? factorVolumen : 1))
  const mensajes = Math.round(c.mensajes * (c.inversion_cop > 0 ? factorVolumen : 1))
  const cotizaciones = Math.max(c.cotizaciones > 0 ? 1 : 0, Math.round(c.cotizaciones * (c.inversion_cop > 0 ? factorVolumen * Math.min(1.15, factorPalanca) : 1)))
  const multVentas = c.inversion_cop > 0 ? factorVolumen * factorPalanca : 1
  const ventas = Math.max(c.ventas > 0 ? 1 : 0, Math.round(c.ventas * multVentas))
  const valorVentas = Math.round(c.valor_ventas_cop * multVentas)

  const costoPorVenta = inversion > 0 && ventas > 0 ? Math.round(inversion / ventas) : inversion > 0 ? inversion : 0
  const roas = inversion > 0 ? Number((valorVentas / inversion).toFixed(2)) : null
  const ctrPct = alcance > 0 ? Number(((clics * 100) / alcance).toFixed(2)) : 0
  const tasaCierrePct = cotizaciones > 0 ? Number(((ventas * 100) / cotizaciones).toFixed(1)) : 0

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

function construirAnalisisPsicologia(db, embudo, segmento) {
  const posts = db.prepare('SELECT * FROM publicaciones').all()
  const postsFiltrados = segmento === 'taller' || segmento === 'particular'
    ? posts.filter((p) => p.segmento_objetivo === segmento || p.segmento_objetivo === 'ambos')
    : posts

  const grupos = new Map()
  for (const p of postsFiltrados) {
    if (!grupos.has(p.gatillo_psicologico)) {
      grupos.set(p.gatillo_psicologico, {
        gatillo: p.gatillo_psicologico,
        piezas: 0,
        alcance: 0,
        interacciones: 0,
        clics: 0,
        mensajes: 0,
        ejemplo: p.texto,
      })
    }
    const g = grupos.get(p.gatillo_psicologico)
    g.piezas += 1
    g.alcance += p.alcance
    g.interacciones += p.interacciones
    g.clics += p.clics_enlace
    g.mensajes += p.mensajes_directos
  }

  const rendimientoPorGatillo = [...grupos.values()]
    .map((g) => ({
      ...g,
      alcance_promedio: Math.round(g.alcance / g.piezas),
      er_pct: g.alcance > 0 ? Number(((g.interacciones * 100) / g.alcance).toFixed(2)) : 0,
      ctr_pct: g.alcance > 0 ? Number(((g.clics * 100) / g.alcance).toFixed(2)) : 0,
      dms_por_mil: g.alcance > 0 ? Number(((g.mensajes * 1000) / g.alcance).toFixed(2)) : 0,
    }))
    .sort((a, b) => b.alcance_promedio - a.alcance_promedio)

  const etapasFriccion = [
    {
      etapa: '1. Alcance → Clic',
      conversion_pct: embudo.alcance > 0 ? Number(((embudo.clics * 100) / embudo.alcance).toFixed(2)) : 0,
      diagnostico_psicologico: 'Ceguera al banner ante avisos genéricos ("Tenemos repuestos"). Los síntomas específicos multiplican hasta 10x el alcance.',
      antidoto: 'Saliencia atencional: abrir con síntoma/dolor real del conductor o urgencia del taller.',
    },
    {
      etapa: '2. Clic → Mensaje',
      conversion_pct: embudo.clics > 0 ? Number(((embudo.mensajes * 100) / embudo.clics).toFixed(1)) : 0,
      diagnostico_psicologico: 'Carga cognitiva: si el usuario cae en un chat vacío sin referencia de repuesto, abandona.',
      antidoto: 'Fluidez cognitiva: enlace directo ?c=WA-CMP01 / ?c=WA-LANZ01 con SKU precargado.',
    },
    {
      etapa: '3. Mensaje → Cotización',
      conversion_pct: embudo.mensajes > 0 ? Number(((embudo.cotizaciones * 100) / embudo.mensajes).toFixed(1)) : 0,
      diagnostico_psicologico: 'Fricción por incertidumbre: dudas de compatibilidad o miedo a costos ocultos de envío.',
      antidoto: 'Certidumbre + transparencia: ficha con año/motor, garantía y domicilio informado antes.',
    },
    {
      etapa: '4. Cotización → Venta',
      conversion_pct: embudo.cotizaciones > 0 ? Number(((embudo.ventas * 100) / embudo.cotizaciones).toFixed(1)) : 0,
      diagnostico_psicologico: 'Enfriamiento emocional y sesgo de presente: >4 h de espera cae de 77 % a 28 % de cierre.',
      antidoto: 'SLA Make (2 min jurado / 2 h prod) + Variante B (máx. 2 mensajes) + anclaje INAUGURA12.',
    },
  ]

  return {
    perfiles: PERFILES_PSICOLOGICOS,
    palancas: Object.values(PALANCAS_PSICOLOGICAS),
    etapas_friccion: etapasFriccion,
    rendimiento_por_gatillo: rendimientoPorGatillo,
    total_publicaciones_analizadas: postsFiltrados.length,
    insight_sla_cierre: { cierre_hasta_4h_pct: 77, cierre_mas_4h_pct: 28 },
  }
}

export function obtenerPanelMarketing(db, { recorteInversionPct = 0, segmento = 'todos', palanca = 'aversion_perdida_sla' } = {}) {
  const campanasRaw = db.prepare('SELECT * FROM campanas ORDER BY es_lanzamiento DESC, inversion_cop DESC, campana_id').all()
  const solicitudesAtribuidas = db.prepare(`
    SELECT campana_origen, COUNT(*) AS n, COALESCE(SUM(total_cop), 0) AS total_cop
    FROM solicitudes
    WHERE campana_origen IS NOT NULL
    GROUP BY campana_origen
  `).all()
  const atribMap = Object.fromEntries(solicitudesAtribuidas.map((r) => [r.campana_origen, r]))

  const cfgRows = db.prepare("SELECT clave, valor FROM config_negocio WHERE clave IN ('costo_max_por_venta_cop', 'roas_umbral_minimo')").all()
  const cfg = Object.fromEntries(cfgRows.map((r) => [r.clave, Number(r.valor)]))
  const costoMaxVenta = cfg.costo_max_por_venta_cop ?? 220000
  const roasUmbral = cfg.roas_umbral_minimo ?? 2.5
  const factor = Math.max(0.1, Math.min(1, 1 - recorteInversionPct / 100))
  const palancaObj = PALANCAS_PSICOLOGICAS[palanca] ?? PALANCAS_PSICOLOGICAS.ninguna

  const filtradasPorSegmento = segmento === 'taller'
    ? campanasRaw.filter((c) => PERFILES_PSICOLOGICOS.taller.campanas_clave.includes(c.campana_id))
    : segmento === 'particular'
      ? campanasRaw.filter((c) => PERFILES_PSICOLOGICOS.particular.campanas_clave.includes(c.campana_id))
      : campanasRaw

  const campanas = filtradasPorSegmento.map((c) => {
    const extra = atribMap[c.campana_id] ?? { n: 0, total_cop: 0 }
    const base = calcularMetricasCampana(c, 1, 1)
    const simulado = calcularMetricasCampana(c, factor, palancaObj.factor_conversion)
    const superaCostoMax = base.inversion_cop > 0 && base.costo_por_venta_cop > costoMaxVenta
    const roasBajoUmbral = base.roas !== null && base.roas < roasUmbral
    return {
      ...base,
      solicitudes_mvp: extra.n,
      valor_mvp_cop: extra.total_cop,
      supera_costo_max: superaCostoMax,
      roas_bajo_umbral: roasBajoUmbral,
      escenario_recorte: simulado,
    }
  })

  const pagas = campanas.filter((c) => c.inversion_cop > 0)
  const totInvBase = pagas.reduce((s, c) => s + c.inversion_cop, 0)
  const totVentasPagasBase = pagas.reduce((s, c) => s + c.ventas, 0)
  const totValorPagasBase = pagas.reduce((s, c) => s + c.valor_ventas_cop, 0)

  const totInvSim = pagas.reduce((s, c) => s + c.escenario_recorte.inversion_cop, 0)
  const totVentasPagasSim = pagas.reduce((s, c) => s + c.escenario_recorte.ventas, 0)
  const totValorPagasSim = pagas.reduce((s, c) => s + c.escenario_recorte.valor_ventas_cop, 0)

  const embudo = {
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
      ventas_pauta: totVentasPagasBase,
      valor_ventas_pauta_cop: totValorPagasBase,
      costo_por_venta_global_cop: totVentasPagasBase > 0 ? Math.round(totInvBase / totVentasPagasBase) : 0,
      roas_global: totInvBase > 0 ? Number((totValorPagasBase / totInvBase).toFixed(2)) : 0,
    },
    simulacion_recorte: {
      recorte_pct: recorteInversionPct,
      palanca: palancaObj.nombre,
      inversion_total_cop: totInvSim,
      ahorro_inversion_cop: totInvBase - totInvSim,
      ventas_proyectadas: totVentasPagasSim,
      valor_ventas_proyectado_cop: totValorPagasSim,
      costo_por_venta_cop: totVentasPagasSim > 0 ? Math.round(totInvSim / totVentasPagasSim) : 0,
      roas_proyectado: totInvSim > 0 ? Number((totValorPagasSim / totInvSim).toFixed(2)) : 0,
    },
    alertas_roas: campanas.filter((c) => c.roas_bajo_umbral).map((c) => ({
      campana_id: c.campana_id,
      nombre: c.nombre,
      roas: c.roas,
      umbral: roasUmbral,
      costo_por_venta_cop: c.costo_por_venta_cop,
    })),
    embudo,
    psicologia_consumidor: construirAnalisisPsicologia(db, embudo, segmento),
    campanas,
  }
}

export function normalizarCodigoCampana(raw) {
  const clean = String(raw ?? '').trim()
  if (!clean) return null
  return /^[A-Za-z0-9_-]{1,40}$/.test(clean) ? clean : null
}

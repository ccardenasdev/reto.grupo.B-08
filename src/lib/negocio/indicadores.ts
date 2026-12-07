// Los 9 indicadores del reto (línea base vs meta), portados de frente-de-negocio/src/engine/indicadores.mjs.
// Usan las solicitudes reales de la tienda (resumidas, sin datos personales) y los datos del módulo.
import { panelMarketing } from './marketing'
import { inventarioInv01 } from './precios'
import type { DatosNegocio, DatosTablero } from './tipos'

export type EstadoIndicador = 'cumple' | 'en_curso' | 'atencion'

export type Indicador = {
  num: number
  id: string
  nombre: string
  formula: string
  linea_base: string
  meta: string
  actual_mesa: string
  valor_numerico: number | null
  estado: EstadoIndicador
}

export function calcularMediana(valores: number[]): number | null {
  const nums = valores.map(Number).filter((n) => Number.isFinite(n)).sort((a, b) => a - b)
  if (nums.length === 0) return null
  const mid = Math.floor(nums.length / 2)
  return nums.length % 2 !== 0 ? Number(nums[mid].toFixed(2)) : Number(((nums[mid - 1] + nums[mid]) / 2).toFixed(2))
}

const GANADAS = ['aprobada', 'alistada', 'en_ruta', 'entregada', 'precio_enviado']
const CERRADAS = [...GANADAS, 'perdida']

export function calcularNueveIndicadores(datos: DatosNegocio, tablero: DatosTablero) {
  const solicitudes = tablero.solicitudes
  const pqr = datos.pqr
  const kb = datos.base_conocimiento.filter((k) => k.activo).length
  const abRows = [...datos.ab].sort((a, b) => a.variante.localeCompare(b.variante))
  const rfm = tablero.rfm
  const marketing = panelMarketing(datos, { recorteInversionPct: 20 })
  const inv01 = inventarioInv01(datos)

  // 1. Tiempo de respuesta (mediana; línea base 4 h -> meta < 4 h)
  const horasResp = solicitudes
    .filter((s) => s.precio_enviado_at || s.alerta_make_at)
    .map((s) => {
      const fin = new Date((s.precio_enviado_at || s.alerta_make_at) as string).getTime()
      const ini = new Date(s.recibida_at).getTime()
      return Math.max(0.01, (fin - ini) / 3600000)
    })
  const medianaHorasMesa = calcularMediana(horasResp)

  // 2. Respuestas automáticas (0 % -> IA con base de conocimiento + avisos Make)
  const conRespuestaAuto = solicitudes.filter((s) => s.mensajes_enviados > 0 || s.alerta_make_at).length
  const pctAutoSolicitudes = solicitudes.length > 0 ? Math.round((conRespuestaAuto * 100) / solicitudes.length) : 0
  const pctCoberturaIa = pqr.length > 0 ? Math.round((Math.min(kb, pqr.length) * 100) / pqr.length) : 100
  const respuestasAutoPct = Math.max(pctAutoSolicitudes, kb >= 12 ? 100 : pctCoberturaIa)

  // 3. Tasa de cierre (45,8 % -> igual o mayor)
  const totalCampCot = marketing.campanas.reduce((s, c) => s + (c.cotizaciones || 0), 0)
  const totalCampVen = marketing.campanas.reduce((s, c) => s + (c.ventas || 0), 0)
  const solCerradas = solicitudes.filter((s) => CERRADAS.includes(s.estado))
  const solGanadas = solicitudes.filter((s) => GANADAS.includes(s.estado))
  const tasaCierreMesa = totalCampCot + solCerradas.length > 0
    ? Number((((totalCampVen + solGanadas.length) * 100) / (totalCampCot + solCerradas.length)).toFixed(1))
    : 0

  // 4. Cotizaciones con canal (73 consultas sin vincular en la línea base -> 100 %)
  const conCanal = solicitudes.filter((s) => s.canal && String(s.canal).trim() !== '').length
  const pctConCanal = solicitudes.length > 0 ? Number(((conCanal * 100) / solicitudes.length).toFixed(1)) : 100
  const conCampana = solicitudes.filter((s) => s.con_campana).length

  // 5. Recuperadas tras recordatorio (7 perdidas por "Sin seguimiento" -> A/B + Make)
  const abConversiones = abRows.reduce((s, a) => s + a.conversiones, 0)
  const abEnvios = abRows.reduce((s, a) => s + a.envios, 0)
  const avisosMakeSla = tablero.avisos_sla_total
  const tasaRecuperacionAb = abEnvios > 0 ? Number(((abConversiones * 100) / abEnvios).toFixed(1)) : 0

  // 6. Venta cruzada (pedidos con 2 o más productos distintos)
  const ventasCruzadas = solicitudes.filter((s) => s.skus >= 2).length
  const pctVentaCruzada = solicitudes.length > 0 ? Number(((ventasCruzadas * 100) / solicitudes.length).toFixed(1)) : 0

  // 7. Conversión por segmento (taller vs particular)
  const porSegmento = (['taller', 'particular'] as const).map((seg) => {
    const subSol = solicitudes.filter((s) => s.tipo_cliente === seg)
    const subGan = subSol.filter((s) => s.estado !== 'perdida').length
    const subRfm = rfm.filter((r) => r.tipo_cliente === seg)
    return {
      segmento: seg,
      etiqueta: seg === 'taller' ? 'Taller (recurrente y a crédito)' : 'Particular (una compra)',
      solicitudes_mesa: subSol.length,
      activas_o_ganadas: subGan,
      conversion_mesa_pct: subSol.length > 0 ? Number(((subGan * 100) / subSol.length).toFixed(1)) : 0,
      cuentas_rfm: subRfm.length,
      compras_rfm: subRfm.reduce((s, r) => s + r.frecuencia_compras, 0),
      monto_rfm_cop: subRfm.reduce((s, r) => s + r.monto_total_cop, 0),
    }
  })

  // 8. ROAS por campaña pagada
  const campanasRoas = marketing.campanas
    .filter((c) => c.inversion_cop > 0)
    .map((c) => ({
      campana_id: c.campana_id,
      nombre: c.nombre,
      canal: c.canal,
      inversion_cop: c.inversion_cop,
      valor_ventas_cop: c.valor_ventas_cop,
      roas_base: c.roas,
      roas_sim_20: c.escenario_recorte.roas,
      cumple_umbral: (c.roas ?? 0) >= marketing.umbrales.roas_umbral_minimo,
    }))

  // 9. Conversión por variante A/B del recordatorio
  const versionesAb = abRows.map((a) => ({
    variante: a.variante,
    nombre: a.nombre,
    envios: a.envios,
    respuestas: a.respuestas,
    conversiones: a.conversiones,
    tasa_respuesta_pct: a.envios > 0 ? Number(((a.respuestas * 100) / a.envios).toFixed(1)) : 0,
    tasa_conversion_pct: a.envios > 0 ? Number(((a.conversiones * 100) / a.envios).toFixed(1)) : 0,
  }))
  const ganadoraAb = [...versionesAb].sort((a, b) => b.tasa_conversion_pct - a.tasa_conversion_pct)[0] ?? null

  const lista: Indicador[] = [
    {
      num: 1, id: 'tiempo_respuesta', nombre: 'Tiempo de respuesta',
      formula: 'MEDIAN(horas hasta enviar precio)',
      linea_base: '4,0 h (mediana caso; 77 % cierre ≤4 h)',
      meta: '< 4,0 h (2 min prueba jurado)',
      actual_mesa: medianaHorasMesa !== null ? `${medianaHorasMesa} h (${Math.round(medianaHorasMesa * 60)} min)` : 'Sin dato',
      valor_numerico: medianaHorasMesa,
      estado: medianaHorasMesa !== null && medianaHorasMesa < 4 ? 'cumple' : 'atencion',
    },
    {
      num: 2, id: 'respuestas_automaticas', nombre: 'Respuestas automáticas',
      formula: 'Cobertura IA Gemini v3.0 + SLA Make',
      linea_base: '0 % (manual sin IA ni webhooks)',
      meta: 'La mesa (≥ 80 %)',
      actual_mesa: `${respuestasAutoPct} % (${kb} KB · ${pctAutoSolicitudes} % SLA)`,
      valor_numerico: respuestasAutoPct,
      estado: respuestasAutoPct >= 80 ? 'cumple' : 'en_curso',
    },
    {
      num: 3, id: 'tasa_cierre', nombre: 'Tasa de cierre (COT-01)',
      formula: 'Ventas o aprobadas / Cotizaciones cerradas',
      linea_base: '45,8 % (44 de 96; 52 perdidas)',
      meta: '≥ 45,8 %',
      actual_mesa: `${tasaCierreMesa} %`,
      valor_numerico: tasaCierreMesa,
      estado: tasaCierreMesa >= 45.8 ? 'cumple' : 'atencion',
    },
    {
      num: 4, id: 'cotizaciones_con_canal', nombre: 'Cotizaciones con canal',
      formula: 'Solicitudes con canal válido / Total',
      linea_base: '73 consultas sin vincular (histórico)',
      meta: '100 %',
      actual_mesa: `${pctConCanal} % (${conCanal}/${solicitudes.length} · ${conCampana} con ?c=)`,
      valor_numerico: pctConCanal,
      estado: pctConCanal >= 100 ? 'cumple' : 'atencion',
    },
    {
      num: 5, id: 'recuperadas_recordatorio', nombre: 'Recuperadas tras recordatorio',
      formula: 'Conversiones A/B + avisos Make (máx. 2 msg)',
      linea_base: '0 (7 perdidas por "Sin seguimiento")',
      meta: 'Recuperación activa ≤ 2 mensajes',
      actual_mesa: `${abConversiones} recup. (${tasaRecuperacionAb} %) · ${avisosMakeSla} avisos Make`,
      valor_numerico: abConversiones,
      estado: abConversiones > 0 ? 'cumple' : 'en_curso',
    },
    {
      num: 6, id: 'venta_cruzada', nombre: 'Venta cruzada',
      formula: 'Pedidos E-Commerce con ≥ 2 SKUs distintos',
      linea_base: 'Sin registro (1 SKU por venta)',
      meta: 'Habilitada en E-Commerce',
      actual_mesa: `${ventasCruzadas} pedidos (${pctVentaCruzada} %)`,
      valor_numerico: ventasCruzadas,
      estado: ventasCruzadas > 0 ? 'cumple' : 'en_curso',
    },
    {
      num: 7, id: 'conversion_segmento', nombre: 'Conversión por segmento',
      formula: 'Taller (crédito) vs Particular (1 compra)',
      linea_base: '45,8 % global sin segmentar',
      meta: 'Trazabilidad y mejora por segmento',
      actual_mesa: `Taller ${porSegmento[0].conversion_mesa_pct} % · Part. ${porSegmento[1].conversion_mesa_pct} %`,
      valor_numerico: porSegmento[0].solicitudes_mesa + porSegmento[1].solicitudes_mesa,
      estado: 'cumple',
    },
    {
      num: 8, id: 'roas_campana', nombre: 'ROAS por campaña',
      formula: 'Valor ventas atribuidas / Inversión pauta',
      linea_base: 'CMP-01: 0.09x · CMP-02: 1.81x (sin ?c=)',
      meta: `ROAS ≥ ${marketing.umbrales.roas_umbral_minimo}x (Escenario -20 %)`,
      actual_mesa: `${marketing.resumen_pauta.roas_global}x global → ${marketing.simulacion_recorte.roas_proyectado}x (-20 %)`,
      valor_numerico: marketing.resumen_pauta.roas_global,
      estado: marketing.resumen_pauta.roas_global >= marketing.umbrales.roas_umbral_minimo ? 'cumple' : 'en_curso',
    },
    {
      num: 9, id: 'conversion_ab', nombre: 'Conversión versión A/B recordatorio',
      formula: 'Conversiones / Envíos por variante A vs B',
      linea_base: '0 % (sin experimento A/B)',
      meta: 'Gana la versión que convierte mejor',
      actual_mesa: ganadoraAb
        ? `Gana ${ganadoraAb.variante} (${ganadoraAb.tasa_conversion_pct} % vs ${versionesAb.find((v) => v.variante !== ganadoraAb.variante)?.tasa_conversion_pct ?? 0} %)`
        : 'Sin datos',
      valor_numerico: ganadoraAb?.tasa_conversion_pct ?? 0,
      estado: ganadoraAb ? 'cumple' : 'en_curso',
    },
  ]

  return {
    reto_contexto: {
      cotizaciones_base: 96,
      perdidas_base: 52,
      tasa_cierre_base_pct: 45.8,
      mediana_horas_base: 4,
      inv_hoja_unidades: inv01.reduce((s, i) => s + (i.stock_registrado ?? 0), 0),
      inv_fisicas_unidades: inv01.reduce((s, i) => s + i.stock_fisico, 0),
      inv_criticos_actual: inv01.filter((i) => i.estado_inv01 === 'CRITICO').length,
      inv_reordenar_actual: inv01.filter((i) => i.estado_inv01 === 'REORDENAR').length,
      cumplidos: lista.filter((i) => i.estado === 'cumple').length,
      total: lista.length,
    },
    indicadores: lista,
    desglose: {
      por_segmento: porSegmento,
      roas_campanas: campanasRoas,
      ab_recordatorio: versionesAb,
      ganadora_ab: ganadoraAb,
      ventas_cruzadas_count: ventasCruzadas,
      total_solicitudes: solicitudes.length,
    },
  }
}

export type NueveIndicadores = ReturnType<typeof calcularNueveIndicadores>

/** Avance visual (0-100) de cada indicador, como en el tablero original. */
export function avanceIndicador(ind: Indicador): number {
  const v = Number(ind.valor_numerico)
  if (ind.id === 'tiempo_respuesta') {
    if (!Number.isFinite(v) || ind.valor_numerico === null) return 10
    return Math.max(18, Math.min(100, Math.round(((4 - Math.min(4, v)) / 4) * 100)))
  }
  if (ind.id === 'roas_campana') return Math.min(100, Math.round(((v || 0) / 3) * 100))
  if (ind.id === 'recuperadas_recordatorio') return Math.min(100, Math.max(15, (v || 0) * 18))
  if (ind.id === 'venta_cruzada') return Math.min(100, Math.max(12, (v || 0) * 35))
  if (ind.id === 'conversion_segmento') return 100
  return Math.max(10, Math.min(100, Math.round(v || 0)))
}

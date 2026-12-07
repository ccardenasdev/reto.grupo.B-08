// Cartera RFM (Recencia, Frecuencia, Monetario) por segmento y por tipo de cliente.
// Portado de frente-de-negocio/src/engine/rfm.mjs. El acceso (solo gerencia y dueño) lo valida la base.
import type { ClienteRfm } from './tipos'

export function carteraRfm(filas: ClienteRfm[]) {
  const clientes = [...filas].sort(
    (a, b) => b.r_score + b.f_score + b.m_score - (a.r_score + a.f_score + a.m_score) || b.monto_total_cop - a.monto_total_cop,
  )

  const porSegmento = new Map<string, {
    segmento: string
    clientes: number
    frecuencia_total: number
    monto_total_cop: number
    margen_total_cop: number
    recencia_promedio_dias: number
  }>()
  for (const c of clientes) {
    const acc = porSegmento.get(c.segmento_rfm) ?? {
      segmento: c.segmento_rfm, clientes: 0, frecuencia_total: 0, monto_total_cop: 0, margen_total_cop: 0, recencia_promedio_dias: 0,
    }
    acc.clientes += 1
    acc.frecuencia_total += c.frecuencia_compras
    acc.monto_total_cop += c.monto_total_cop
    acc.margen_total_cop += c.margen_aportado_cop
    acc.recencia_promedio_dias += c.recencia_dias
    porSegmento.set(c.segmento_rfm, acc)
  }

  const montoGlobal = clientes.reduce((s, c) => s + c.monto_total_cop, 0) || 1
  const segmentos = [...porSegmento.values()].map((s) => ({
    ...s,
    recencia_promedio_dias: Number((s.recencia_promedio_dias / s.clientes).toFixed(1)),
    ticket_promedio_cop: Math.round(s.monto_total_cop / Math.max(1, s.frecuencia_total)),
    valor_promedio_cliente_cop: Math.round(s.monto_total_cop / s.clientes),
    participacion_pct: Number(((s.monto_total_cop * 100) / montoGlobal).toFixed(1)),
  }))

  const valorPorTipo = (['taller', 'particular'] as const).map((tipo) => {
    const sub = clientes.filter((c) => c.tipo_cliente === tipo)
    const monto = sub.reduce((s, c) => s + c.monto_total_cop, 0)
    const margen = sub.reduce((s, c) => s + c.margen_aportado_cop, 0)
    const compras = sub.reduce((s, c) => s + c.frecuencia_compras, 0)
    return {
      tipo_cliente: tipo,
      clientes: sub.length,
      compras_totales: compras,
      monto_total_cop: monto,
      margen_total_cop: margen,
      ticket_promedio_cop: compras > 0 ? Math.round(monto / compras) : 0,
      participacion_pct: Number(((monto * 100) / montoGlobal).toFixed(1)),
    }
  })

  return {
    total_clientes: clientes.length,
    segmentos_count: segmentos.length,
    monto_total_cop: montoGlobal,
    segmentos,
    valor_por_tipo: valorPorTipo,
    cartera: clientes,
  }
}

export type CarteraRfm = ReturnType<typeof carteraRfm>

// Gráficos del frente de negocio, restaurados del módulo original (frente-de-negocio/src/public/app.js).
// Colores con los tokens de la app; los textos van en tinta o suave, nunca en el color de la serie,
// y cada estado lleva su etiqueta escrita: el color nunca es la única pista.
import { Fragment, useState, type KeyboardEvent } from 'react'
import { cop } from '../../../lib/formato'
import type { PanelMarketing } from '../../../lib/negocio/marketing'
import { roasTxt } from './comun'

type Tono = 'senal' | 'ok' | 'aviso' | 'peligro' | 'asesor' | 'suave'
const RELLENO: Record<Tono, string> = {
  senal: 'bg-senal', ok: 'bg-ok', aviso: 'bg-aviso', peligro: 'bg-peligro', asesor: 'bg-asesor', suave: 'bg-suave',
}

/** Barra horizontal de avance (0-100). El valor va escrito al lado: la barra es solo apoyo visual. */
export function BarraAvance({ pct, tono = 'senal', delgada = false }: { pct: number; tono?: Tono; delgada?: boolean }) {
  const ancho = Math.max(0, Math.min(100, pct))
  return (
    <div aria-hidden="true" className={`w-full overflow-hidden rounded-full bg-linea/60 ${delgada ? 'h-1.5' : 'h-2'}`}>
      <div className={`h-full rounded-full ${RELLENO[tono]}`} style={{ width: `${ancho}%` }} />
    </div>
  )
}

/** Medio arco con el ROAS proyectado sobre una escala de 0 a 5x; marca el umbral y el ROAS actual. */
export function ArcoRoas({ base, proyectado, umbral, className = 'h-16 w-28' }: { base: number; proyectado: number; umbral: number; className?: string }) {
  const escala = (v: number) => Math.max(0, Math.min(1, v / 5))
  const punto = (t: number, r = 46) => ({ x: 60 + -r * Math.cos(Math.PI * t), y: 58 - r * Math.sin(Math.PI * t) })
  const u1 = punto(escala(umbral), 38)
  const u2 = punto(escala(umbral), 54)
  const b = punto(escala(base))
  const color = proyectado >= umbral ? 'var(--color-ok)' : 'var(--color-peligro)'
  const arco = 'M 14 58 A 46 46 0 0 1 106 58'
  return (
    <svg viewBox="0 0 120 66" className={`${className} shrink-0`} role="img"
      aria-label={`ROAS proyectado ${roasTxt(proyectado)} frente a ${roasTxt(base)} actual; umbral ${roasTxt(umbral)}`}>
      <path d={arco} fill="none" stroke="var(--color-linea)" strokeWidth="9" strokeLinecap="round" />
      <path d={arco} fill="none" stroke={color} strokeWidth="9" strokeLinecap="round" pathLength={100}
        strokeDasharray={`${escala(proyectado) * 100} 100`} />
      <line x1={u1.x} y1={u1.y} x2={u2.x} y2={u2.y} stroke="var(--color-tinta)" strokeWidth="1.5" />
      <circle cx={b.x} cy={b.y} r="3.5" fill="#fff" stroke="var(--color-tinta)" strokeWidth="1.5" />
      <text x="60" y="47" textAnchor="middle" fontSize="15" fontWeight="700" fill="var(--color-tinta)">{roasTxt(proyectado)}</text>
      <text x="60" y="62" textAnchor="middle" fontSize="8.5" fill="var(--color-suave)">vs {roasTxt(base)} actual</text>
    </svg>
  )
}

type CampanaMk = PanelMarketing['campanas'][number]

/**
 * Matriz ROAS vs costo por venta de las campañas pagas. Cada burbuja es la campaña hoy (tamaño = valor vendido);
 * el punto pequeño es la misma campaña con el recorte de inversión. Clic, Enter o foco muestran el detalle.
 */
export function MatrizRoasCpa({ campanas, umbrales, recorte }: {
  campanas: CampanaMk[]
  umbrales: { costo_max_por_venta_cop: number; roas_umbral_minimo: number }
  recorte: number
}) {
  const pagas = campanas.filter((c) => c.inversion_cop > 0)
  const [sel, setSel] = useState<string | null>(null)
  const seleccionada = pagas.find((c) => c.campana_id === sel) ?? null

  const W = 540
  const H = 265
  const pad = { l: 48, r: 20, t: 22, b: 38 }
  const pw = W - pad.l - pad.r
  const ph = H - pad.t - pad.b
  // 10 % de aire arriba y a la derecha para que ningún punto quede pegado al borde.
  const maxCpa = 1.1 * Math.max(umbrales.costo_max_por_venta_cop * 1.35, ...pagas.map((c) => c.costo_por_venta_cop ?? 0), 720000)
  const maxRoas = 1.1 * Math.max(umbrales.roas_umbral_minimo * 1.5, ...pagas.map((c) => Math.max(c.roas ?? 0, c.escenario_recorte.roas ?? 0)), 6.2)
  const xDe = (cpa: number) => pad.l + Math.min(1, Math.max(0, cpa / maxCpa)) * pw
  const yDe = (roas: number) => pad.t + ph - Math.min(1, Math.max(0, roas / maxRoas)) * ph
  const xU = xDe(umbrales.costo_max_por_venta_cop)
  const yU = yDe(umbrales.roas_umbral_minimo)

  // Etiquetas sin choques: arriba de la burbuja, si choca abajo, si vuelve a chocar a la derecha.
  const colocadas: { x: number; y: number }[] = []
  const marcas = pagas.map((c) => {
    const x1 = xDe(c.costo_por_venta_cop ?? 0)
    const y1 = yDe(c.roas ?? 0)
    const x2 = xDe(c.escenario_recorte.costo_por_venta_cop ?? 0)
    const y2 = yDe(c.escenario_recorte.roas ?? 0)
    const radio = Math.max(9, Math.min(17, 8 + Math.round((c.valor_ventas_cop || 0) / 300000)))
    let lx = x1
    let ly = y1 - radio - 6
    let ancla: 'middle' | 'start' = 'middle'
    const choca = (px: number, py: number) => colocadas.some((p) => Math.abs(p.x - px) < 108 && Math.abs(p.y - py) < 18)
    if (choca(lx, ly)) {
      ly = y1 + radio + 14
      if (choca(lx, ly)) {
        lx = x1 + radio + 8
        ly = y1 + 4
        ancla = 'start'
      }
    }
    colocadas.push({ x: lx, y: ly })
    return { c, x1, y1, x2, y2, radio, lx, ly, ancla }
  })

  const alternar = (id: string) => setSel((s) => (s === id ? null : id))
  const teclas = (id: string) => (e: KeyboardEvent) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      alternar(id)
    }
  }
  const halo = { paintOrder: 'stroke', stroke: '#fff', strokeWidth: 4, strokeLinejoin: 'round' } as const

  if (pagas.length === 0) return <p className="text-sm text-suave">No hay campañas pagas para comparar.</p>

  return (
    <div>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full max-w-3xl" role="group" aria-label="Matriz ROAS frente a costo por venta de las campañas pagas">
        <rect x={pad.l} y={pad.t} width={Math.max(0, xU - pad.l)} height={Math.max(0, yU - pad.t)} fill="var(--color-ok-fondo)" />
        <rect x={xU} y={yU} width={Math.max(0, pad.l + pw - xU)} height={Math.max(0, pad.t + ph - yU)} fill="var(--color-peligro-fondo)" />
        <text x={pad.l + 8} y={yU - 8} fontSize="9" fontWeight="700" fill="var(--color-ok)">ESCALAR</text>
        <text x={pad.l + pw - 6} y={yU + 14} textAnchor="end" fontSize="9" fontWeight="700" fill="var(--color-peligro)">ALERTA MAKE</text>

        <line x1={xU} y1={pad.t} x2={xU} y2={pad.t + ph} stroke="var(--color-aviso)" strokeDasharray="4 4" strokeWidth="1.3" />
        <text x={xU + 5} y={pad.t + ph - 7} fontSize="9" fontWeight="600" fill="var(--color-tinta)" style={halo}>
          Costo máx. {cop(umbrales.costo_max_por_venta_cop)}
        </text>
        <line x1={pad.l} y1={yU} x2={pad.l + pw} y2={yU} stroke="var(--color-peligro)" strokeDasharray="4 4" strokeWidth="1.3" />
        <text x={pad.l + pw - 6} y={yU - 5} textAnchor="end" fontSize="9" fontWeight="600" fill="var(--color-tinta)" style={halo}>
          Umbral {roasTxt(umbrales.roas_umbral_minimo)}
        </text>

        <line x1={pad.l} y1={pad.t} x2={pad.l} y2={pad.t + ph} stroke="var(--color-suave)" strokeWidth="1" />
        <line x1={pad.l} y1={pad.t + ph} x2={pad.l + pw} y2={pad.t + ph} stroke="var(--color-suave)" strokeWidth="1" />
        <text x={pad.l + pw / 2} y={H - 9} textAnchor="middle" fontSize="9.5" fontWeight="600" fill="var(--color-suave)">
          Costo por venta (COP) → menor es mejor
        </text>
        <text x="13" y={pad.t + ph / 2} textAnchor="middle" fontSize="9.5" fontWeight="600" fill="var(--color-suave)"
          transform={`rotate(-90 13 ${pad.t + ph / 2})`}>ROAS (x) ↑</text>

        {marcas.map(({ c, x1, y1, x2, y2, radio }) => (
          <g key={`l-${c.campana_id}`} aria-hidden="true">
            <line x1={x1} y1={y1} x2={x2} y2={y2} stroke="var(--color-asesor)" strokeWidth="1.5" strokeDasharray="3 2" />
            <circle cx={x2} cy={y2} r="4.5" fill="var(--color-asesor)" stroke="#fff" strokeWidth="2" />
            <circle cx={x1} cy={y1} r={radio} fill={c.roas_bajo_umbral ? 'var(--color-peligro)' : 'var(--color-ok)'} fillOpacity="0.88"
              stroke={sel === c.campana_id ? 'var(--color-tinta)' : '#fff'} strokeWidth={sel === c.campana_id ? 3 : 2} />
          </g>
        ))}
        {marcas.map(({ c, lx, ly, ancla }) => (
          <text key={`t-${c.campana_id}`} x={lx} y={ly} textAnchor={ancla} fontSize="9.8" fontWeight="700" fill="var(--color-tinta)" style={halo} aria-hidden="true">
            {c.campana_id} ({roasTxt(c.roas)})
          </text>
        ))}
        {marcas.map(({ c, x1, y1, radio }) => (
          <circle
            key={`h-${c.campana_id}`} cx={x1} cy={y1} r={radio + 6} fill="transparent" className="cursor-pointer focus:outline-none"
            role="button" tabIndex={0} aria-pressed={sel === c.campana_id}
            aria-label={`${c.campana_id} ${c.nombre}: ROAS ${roasTxt(c.roas)}, costo por venta ${cop(c.costo_por_venta_cop)}${c.roas_bajo_umbral ? ', bajo el umbral' : ''}`}
            onClick={() => alternar(c.campana_id)} onKeyDown={teclas(c.campana_id)} onMouseEnter={() => setSel(c.campana_id)}
          >
            <title>{`${c.campana_id} · ROAS ${roasTxt(c.roas)} · costo por venta ${cop(c.costo_por_venta_cop)}`}</title>
          </circle>
        ))}
      </svg>

      <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-suave" aria-label="Convenciones">
        <li className="flex items-center gap-1.5"><span className="inline-block size-3 rounded-full bg-ok" aria-hidden="true" />Campaña hoy, en el umbral o sobre él</li>
        <li className="flex items-center gap-1.5"><span className="inline-block size-3 rounded-full bg-peligro" aria-hidden="true" />Campaña hoy, bajo el umbral</li>
        <li className="flex items-center gap-1.5"><span className="inline-block size-2 rounded-full bg-asesor" aria-hidden="true" />Con −{recorte} % de inversión</li>
        <li>Tamaño de la burbuja: valor vendido</li>
      </ul>

      <div className="mt-3 min-h-14 rounded-md border border-linea bg-papel p-3 text-sm" aria-live="polite">
        {seleccionada ? (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <strong>{seleccionada.campana_id} · {seleccionada.nombre}</strong>
              <p className="text-xs text-suave">
                ROAS {roasTxt(seleccionada.roas)} → <strong>{roasTxt(seleccionada.escenario_recorte.roas)}</strong> con −{recorte} % ·
                costo por venta {cop(seleccionada.costo_por_venta_cop)} → {cop(seleccionada.escenario_recorte.costo_por_venta_cop)}
              </p>
            </div>
            <span className="sello bg-white text-grafito">Cierre {seleccionada.tasa_cierre_pct?.toLocaleString('es-CO')} %</span>
          </div>
        ) : (
          <p className="text-suave">Pasa el cursor o haz clic en una burbuja para ver la campaña.</p>
        )}
      </div>
    </div>
  )
}

/** Diagrama de flujo en pasos (recorrido del cliente, embudo). Se apila en pantallas pequeñas. */
export function DiagramaPasos({ pasos, tono }: { pasos: { titulo: string; detalle: string }[]; tono: Tono }) {
  const BORDE: Record<Tono, string> = {
    senal: 'border-senal', ok: 'border-ok', aviso: 'border-aviso', peligro: 'border-peligro', asesor: 'border-asesor', suave: 'border-suave',
  }
  const TEXTO: Record<Tono, string> = {
    senal: 'text-senal', ok: 'text-ok', aviso: 'text-aviso', peligro: 'text-peligro', asesor: 'text-asesor', suave: 'text-suave',
  }
  return (
    <ol className="flex flex-col items-stretch sm:flex-row">
      {pasos.map((p, i) => (
        <Fragment key={p.titulo}>
          <li className={`flex-1 rounded-lg border-2 bg-white p-3 text-center ${BORDE[tono]}`}>
            <p className="text-sm font-bold">{i + 1}. {p.titulo}</p>
            <p className="mt-1 text-xs text-suave">{p.detalle}</p>
          </li>
          {i < pasos.length - 1 && (
            <li aria-hidden="true" className={`flex shrink-0 items-center justify-center py-1 text-lg font-bold sm:px-1.5 sm:py-0 ${TEXTO[tono]}`}>
              <span className="rotate-90 sm:rotate-0">→</span>
            </li>
          )}
        </Fragment>
      ))}
    </ol>
  )
}

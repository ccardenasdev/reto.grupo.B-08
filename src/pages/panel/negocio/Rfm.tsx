import { useMemo, useState } from 'react'
import { cop } from '../../../lib/formato'
import { carteraRfm } from '../../../lib/negocio/rfm'
import type { ClienteRfm } from '../../../lib/negocio/tipos'
import {
  Aviso, BotonFila, Buscador, celda, celdaNum, contiene, Fila, FilaKpis, Kpi, ListaDatos, Modal, Panel, Segmentos, Sello, Tabla, Vacio,
} from './comun'
import { BarraAvance } from './graficos'
import type { PropsPestana } from './Negocio'

const TIPO: Record<string, string> = { taller: 'Taller', particular: 'Particular' }

function DetalleCliente({ c, alCerrar }: { c: ClienteRfm | null; alCerrar: () => void }) {
  if (!c) return null
  const puntaje = c.r_score + c.f_score + c.m_score
  return (
    <Modal abierto ancho="sm" alCerrar={alCerrar}
      titulo={<span className="flex flex-wrap items-center gap-2"><span className="font-mono">{c.cliente_codigo}</span><Sello tono="asesor">{c.segmento_rfm}</Sello></span>}
      subtitulo={`${TIPO[c.tipo_cliente] ?? c.tipo_cliente} · ${c.modalidad_pago} · cuenta seudonimizada`}
    >
      <div className="space-y-4">
        <div className="grid grid-cols-3 gap-2 text-center">
          {([['Recencia', c.r_score], ['Frecuencia', c.f_score], ['Monto', c.m_score]] as const).map(([nombre, v]) => (
            <div key={nombre} className="rounded-md border border-linea p-2">
              <p className="text-xs text-suave">{nombre}</p>
              <p className="text-xl font-semibold tabular-nums">{v}<span className="text-sm font-normal text-suave">/5</span></p>
            </div>
          ))}
        </div>
        <p className="text-sm text-suave">Puntaje R+F+M: <strong className="text-tinta">{puntaje} de 15</strong></p>
        <ListaDatos columnas={1} filas={[
          ['Última compra', `${c.ultima_compra} · hace ${c.recencia_dias} días`],
          ['Compras', c.frecuencia_compras],
          ['Monto total', cop(c.monto_total_cop)],
          ['Margen aportado', cop(c.margen_aportado_cop)],
          ['Cupo de crédito', c.cupo_credito_cop > 0 ? cop(c.cupo_credito_cop) : 'Sin cupo'],
        ]} />
      </div>
    </Modal>
  )
}

/** Cartera RFM por segmento y tipo de cliente. Cuentas seudonimizadas: sin datos personales. */
export default function Rfm({ tablero, errorTablero }: PropsPestana) {
  const r = useMemo(() => (tablero ? carteraRfm(tablero.rfm) : null), [tablero])
  const [segmento, setSegmento] = useState('')
  const [tipo, setTipo] = useState<'todos' | 'taller' | 'particular'>('todos')
  const [busqueda, setBusqueda] = useState('')
  const [abierto, setAbierto] = useState<ClienteRfm | null>(null)

  if (!r) return <Aviso tipo="error">{errorTablero || 'No se pudo cargar la cartera RFM.'}</Aviso>
  if (r.total_clientes === 0) return <Panel><Vacio>Aún no hay clientes en la cartera RFM.</Vacio></Panel>

  const filas = r.cartera.filter((c) =>
    (!segmento || c.segmento_rfm === segmento) && (tipo === 'todos' || c.tipo_cliente === tipo)
    && (!busqueda || contiene(`${c.cliente_codigo} ${c.segmento_rfm} ${c.modalidad_pago}`, busqueda)))
  const taller = r.valor_por_tipo.find((t) => t.tipo_cliente === 'taller')
  const particular = r.valor_por_tipo.find((t) => t.tipo_cliente === 'particular')

  return (
    <>
      <FilaKpis>
        <Kpi titulo="Cartera total" valor={cop(r.monto_total_cop)} detalle={`${r.total_clientes} cuentas seudonimizadas`} />
        <Kpi titulo="Segmentos" valor={r.segmentos_count} detalle={r.segmentos[0] ? `Mayor: ${r.segmentos[0].segmento}` : undefined} />
        <Kpi titulo="Talleres" valor={cop(taller?.monto_total_cop ?? 0)} detalle={`${(taller?.participacion_pct ?? 0).toLocaleString('es-CO')} % del ingreso · ${taller?.clientes ?? 0} cuentas`} />
        <Kpi titulo="Particulares" valor={cop(particular?.monto_total_cop ?? 0)} detalle={`${(particular?.participacion_pct ?? 0).toLocaleString('es-CO')} % del ingreso · ${particular?.clientes ?? 0} cuentas`} />
      </FilaKpis>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3" role="group" aria-label="Filtrar por segmento">
        {r.segmentos.map((s) => {
          const activo = segmento === s.segmento
          return (
            <button key={s.segmento} type="button" aria-pressed={activo} onClick={() => setSegmento(activo ? '' : s.segmento)}
              className={`tarjeta p-3 text-left transition-colors hover:border-grafito ${activo ? 'border-grafito ring-2 ring-grafito/20' : ''}`}>
              <span className="flex items-center justify-between gap-2 text-sm">
                <strong>{s.segmento}</strong>
                <span className="shrink-0 whitespace-nowrap tabular-nums text-suave">{s.participacion_pct.toLocaleString('es-CO')} %</span>
              </span>
              <span className="mt-1 block text-lg font-semibold tabular-nums">{cop(s.monto_total_cop)}</span>
              <span className="my-2 block"><BarraAvance pct={s.participacion_pct} tono="ok" delgada /></span>
              <span className="block text-xs text-suave">
                {s.clientes} {s.clientes === 1 ? 'cliente' : 'clientes'} · ticket {cop(s.ticket_promedio_cop)} · recencia {s.recencia_promedio_dias.toLocaleString('es-CO')} d
              </span>
            </button>
          )
        })}
      </div>

      <Panel relleno={false} titulo="Cuentas" detalle={segmento ? `Segmento ${segmento} · ${filas.length} de ${r.total_clientes}` : 'De mayor a menor puntaje R+F+M.'}
        acciones={
          <>
            {segmento && <button type="button" className="btn-secundario btn-compacto" onClick={() => setSegmento('')}>Quitar filtro</button>}
            <Segmentos etiqueta="Tipo de cliente" valor={tipo} alCambiar={setTipo} opciones={[
              { id: 'todos', texto: 'Todos' }, { id: 'taller', texto: 'Talleres' }, { id: 'particular', texto: 'Particulares' },
            ]} />
            <Buscador valor={busqueda} alCambiar={setBusqueda} etiqueta="Buscar cuenta" />
          </>
        }>
        {filas.length === 0 ? <Vacio>Ninguna cuenta coincide con el filtro.</Vacio> : (
          <Tabla minimo="44rem" columnas={[
            { texto: 'Código' }, { texto: 'Tipo' }, { texto: 'Segmento' }, { texto: 'R·F·M', derecha: true },
            { texto: 'Recencia', derecha: true }, { texto: 'Compras', derecha: true }, { texto: 'Monto', derecha: true },
          ]}>
            {filas.map((c) => (
              <Fila key={c.cliente_codigo} alAbrir={() => setAbierto(c)}>
                <td className={`${celda} font-mono whitespace-nowrap`}><BotonFila alAbrir={() => setAbierto(c)}>{c.cliente_codigo}</BotonFila></td>
                <td className={celda}>{TIPO[c.tipo_cliente] ?? c.tipo_cliente}</td>
                <td className={celda}>{c.segmento_rfm}</td>
                <td className={`${celdaNum} font-mono`}>{c.r_score}·{c.f_score}·{c.m_score}</td>
                <td className={celdaNum}>{c.recencia_dias} d</td>
                <td className={celdaNum}>{c.frecuencia_compras}</td>
                <td className={`${celdaNum} font-semibold`}>{cop(c.monto_total_cop)}</td>
              </Fila>
            ))}
          </Tabla>
        )}
      </Panel>

      <DetalleCliente c={abierto} alCerrar={() => setAbierto(null)} />
    </>
  )
}

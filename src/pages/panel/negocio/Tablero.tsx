import { useMemo, useState } from 'react'
import { cop } from '../../../lib/formato'
import { avanceIndicador, calcularNueveIndicadores, type EstadoIndicador, type Indicador } from '../../../lib/negocio/indicadores'
import {
  Aviso, BarraVista, BotonFila, celda, celdaNum, Fila, FilaKpis, Kpi, ListaDatos, Modal, Panel, roasTxt, Segmentos, Sello, Tabla, useVista,
} from './comun'
import { BarraAvance } from './graficos'
import type { PropsPestana } from './Negocio'

const ESTADO: Record<EstadoIndicador, { texto: string; tono: 'ok' | 'aviso' | 'neutro'; barra: 'ok' | 'asesor' | 'aviso' }> = {
  cumple: { texto: 'En meta', tono: 'ok', barra: 'ok' },
  en_curso: { texto: 'En curso', tono: 'neutro', barra: 'asesor' },
  atencion: { texto: 'Atención', tono: 'aviso', barra: 'aviso' },
}

type Filtro = 'todos' | 'cumple' | 'pendiente'
const VISTAS = ['kpis', 'desglose'] as const

/** Los textos del motor traen decimales con punto ("2.55x"); en pantalla van con coma, como el resto de la app. */
const coma = (t: string) => t.replace(/(\d)\.(\d)/g, '$1,$2')

/** "Variante A · Directa" ya trae la variante en el nombre: no se repite. */
const nombreVariante = (variante: string, nombre: string) =>
  nombre.toLowerCase().startsWith('variante') ? nombre : `Variante ${variante} · ${nombre}`

function DetalleIndicador({ ind, alCerrar }: { ind: Indicador | null; alCerrar: () => void }) {
  if (!ind) return null
  const e = ESTADO[ind.estado]
  return (
    <Modal abierto titulo={`#${ind.num} ${ind.nombre}`} subtitulo={<span className="font-mono text-xs">{ind.formula}</span>} alCerrar={alCerrar} ancho="sm">
      <div className="space-y-4">
        <div className="flex items-center justify-between gap-2">
          <p className="text-2xl font-semibold">{coma(ind.actual_mesa)}</p>
          <Sello tono={e.tono}>{e.texto}</Sello>
        </div>
        <BarraAvance pct={avanceIndicador(ind)} tono={e.barra} />
        <ListaDatos columnas={1} filas={[
          ['Línea base (jul–sep 2026)', coma(ind.linea_base)],
          ['Meta', coma(ind.meta)],
          ['Valor actual', coma(ind.actual_mesa)],
          ['Código', <span className="font-mono">{ind.id}</span>],
        ]} />
      </div>
    </Modal>
  )
}

/** Los 9 indicadores del reto: línea base frente a meta, con el valor actual de la tienda. */
export default function Tablero({ datos, tablero, errorTablero }: PropsPestana) {
  const [vista, setVista] = useVista(VISTAS)
  const [filtro, setFiltro] = useState<Filtro>('todos')
  const [abierto, setAbierto] = useState<Indicador | null>(null)
  const k = useMemo(() => (tablero ? calcularNueveIndicadores(datos, tablero) : null), [datos, tablero])

  if (!k) return <Aviso tipo="error">{errorTablero || 'No se pudieron cargar los indicadores.'}</Aviso>
  const ctx = k.reto_contexto
  const des = k.desglose
  const visibles = k.indicadores.filter((i) => filtro === 'todos' || (filtro === 'cumple' ? i.estado === 'cumple' : i.estado !== 'cumple'))

  return (
    <>
      <BarraVista
        acciones={vista === 'kpis' && (
          <Segmentos etiqueta="Filtrar indicadores" valor={filtro} alCambiar={setFiltro} opciones={[
            { id: 'todos', texto: `Todos ${k.indicadores.length}` },
            { id: 'cumple', texto: `En meta ${ctx.cumplidos}` },
            { id: 'pendiente', texto: `Pendientes ${ctx.total - ctx.cumplidos}` },
          ]} />
        )}
      >
        <Segmentos etiqueta="Vista" valor={vista} alCambiar={setVista} opciones={[
          { id: 'kpis', texto: '9 indicadores' },
          { id: 'desglose', texto: 'Segmento, ROAS y A/B' },
        ]} />
      </BarraVista>

      <FilaKpis>
        <Kpi titulo="Indicadores en meta" valor={`${ctx.cumplidos} de ${ctx.total}`} tono={ctx.cumplidos === ctx.total ? 'ok' : undefined}
          detalle={<span className="mt-1 block w-28"><BarraAvance pct={(ctx.cumplidos * 100) / ctx.total} tono="ok" delgada /></span>} />
        <Kpi titulo="Línea base COT-01" valor={`${ctx.tasa_cierre_base_pct.toLocaleString('es-CO')} %`}
          detalle={`${ctx.cotizaciones_base} cotizaciones · ${ctx.mediana_horas_base} h de mediana`} />
        <Kpi titulo="Auditoría INV-01" valor={`${ctx.inv_fisicas_unidades} / ${ctx.inv_hoja_unidades}`}
          detalle={`Físicas / hoja · ${ctx.inv_criticos_actual} críticos`} tono={ctx.inv_criticos_actual > 0 ? 'peligro' : undefined} />
        <Kpi titulo="Venta cruzada" valor={des.ventas_cruzadas_count}
          detalle={`Gana el A/B: ${des.ganadora_ab ? `${des.ganadora_ab.variante} (${des.ganadora_ab.tasa_conversion_pct.toLocaleString('es-CO')} %)` : '—'}`} />
      </FilaKpis>

      {vista === 'kpis' ? (
        <Panel relleno={false} titulo="Línea base frente a meta" detalle="Selecciona un indicador para ver su fórmula y el detalle.">
          <Tabla minimo="52rem" columnas={[
            { texto: '#' }, { texto: 'Indicador' }, { texto: 'Estado' }, { texto: 'Actual' }, { texto: 'Línea base' }, { texto: 'Meta' }, { texto: 'Avance' },
          ]}>
            {visibles.map((ind) => {
              const e = ESTADO[ind.estado]
              return (
                <Fila key={ind.id} alAbrir={() => setAbierto(ind)}>
                  <td className={`${celda} font-mono text-xs text-suave`}>{ind.num}</td>
                  <td className={`${celda} max-w-64`}><BotonFila alAbrir={() => setAbierto(ind)}>{ind.nombre}</BotonFila></td>
                  <td className={celda}><Sello tono={e.tono}>{e.texto}</Sello></td>
                  <td className={`${celda} font-semibold`}>{coma(ind.actual_mesa)}</td>
                  <td className={`${celda} text-suave`}>{coma(ind.linea_base)}</td>
                  <td className={celda}>{coma(ind.meta)}</td>
                  <td className={`${celda} w-32`}><BarraAvance pct={avanceIndicador(ind)} tono={e.barra} delgada /></td>
                </Fila>
              )
            })}
          </Tabla>
        </Panel>
      ) : (
        <>
          <div className="grid gap-4 xl:grid-cols-2">
            <Panel titulo="#7 Conversión por segmento" detalle="Solicitudes de la tienda frente a la cartera RFM histórica.">
              <div className="grid gap-3 sm:grid-cols-2">
                {des.por_segmento.map((s) => (
                  <div key={s.segmento} className="rounded-lg border border-linea p-3">
                    <div className="flex items-center justify-between gap-2">
                      <strong className="text-sm">{s.etiqueta}</strong>
                      <span className="text-sm font-semibold tabular-nums">{s.conversion_mesa_pct.toLocaleString('es-CO')} %</span>
                    </div>
                    <div className="my-2"><BarraAvance pct={s.conversion_mesa_pct} tono="senal" delgada /></div>
                    <p className="text-xs text-suave">Tienda: {s.activas_o_ganadas} de {s.solicitudes_mesa} activas o ganadas</p>
                    <p className="text-xs text-suave">RFM: {s.cuentas_rfm} cuentas · {s.compras_rfm} compras · {cop(s.monto_rfm_cop)}</p>
                  </div>
                ))}
              </div>
            </Panel>

            <Panel titulo="#9 A/B del recordatorio" detalle="Gana la variante que más convierte.">
              <div className="space-y-3">
                {des.ab_recordatorio.map((a) => {
                  const gana = des.ganadora_ab?.variante === a.variante
                  return (
                    <div key={a.variante} className="rounded-lg border border-linea p-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <strong className="text-sm">{nombreVariante(a.variante, a.nombre)}</strong>
                        <Sello tono={gana ? 'ok' : 'neutro'}>{gana ? 'Gana · ' : ''}{a.tasa_conversion_pct.toLocaleString('es-CO')} % conversión</Sello>
                      </div>
                      <div className="my-2"><BarraAvance pct={a.tasa_conversion_pct} tono={gana ? 'ok' : 'suave'} delgada /></div>
                      <p className="text-xs text-suave">Envíos {a.envios} · respuestas {a.respuestas} ({a.tasa_respuesta_pct.toLocaleString('es-CO')} %) · conversiones {a.conversiones}</p>
                    </div>
                  )
                })}
              </div>
            </Panel>
          </div>

          <Panel relleno={false} titulo="#8 ROAS por campaña" detalle={`Campañas pagas. Umbral: ${roasTxt(datos.config.roas_umbral_minimo)}.`}>
            <Tabla minimo="44rem" columnas={[
              { texto: 'Campaña' }, { texto: 'Canal' }, { texto: 'Inversión', derecha: true }, { texto: 'Ventas', derecha: true },
              { texto: 'ROAS hoy', derecha: true }, { texto: 'Con −20 %', derecha: true }, { texto: 'Estado' },
            ]}>
              {des.roas_campanas.map((c) => (
                <Fila key={c.campana_id}>
                  <td className={celda}><strong className="font-mono">{c.campana_id}</strong><div className="text-xs text-suave">{c.nombre}</div></td>
                  <td className={celda}>{c.canal}</td>
                  <td className={celdaNum}>{cop(c.inversion_cop)}</td>
                  <td className={celdaNum}>{cop(c.valor_ventas_cop)}</td>
                  <td className={`${celdaNum} font-semibold`}>{roasTxt(c.roas_base)}</td>
                  <td className={celdaNum}>{roasTxt(c.roas_sim_20)}</td>
                  <td className={celda}><Sello tono={c.cumple_umbral ? 'ok' : 'aviso'}>{c.cumple_umbral ? 'Cumple' : 'Bajo umbral'}</Sello></td>
                </Fila>
              ))}
            </Tabla>
          </Panel>
        </>
      )}

      <DetalleIndicador ind={abierto} alCerrar={() => setAbierto(null)} />
    </>
  )
}

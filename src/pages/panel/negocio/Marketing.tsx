import { useMemo, useState } from 'react'
import { cop } from '../../../lib/formato'
import { avisarMake } from '../../../lib/negocio/api'
import { PALANCAS, PERFILES, panelMarketing, type CampanaPanel } from '../../../lib/negocio/marketing'
import {
  BarraVista, BotonFila, Buscador, celda, celdaNum, Confirmar, contiene, Fila, FilaKpis, Icono, Kpi, ListaDatos, Modal, num, Panel, pct,
  plural, roasTxt, Segmentos, selectorCompacto, Sello, Tabla, useNotificar, useVista, Vacio,
} from './comun'
import { ArcoRoas, BarraAvance, MatrizRoasCpa } from './graficos'
import type { PropsPestana } from './Negocio'

const VISTAS = ['resumen', 'campanas', 'embudo', 'audiencias'] as const
type Umbrales = { costo_max_por_venta_cop: number; roas_umbral_minimo: number }

function estadoCampana(c: CampanaPanel) {
  if (c.inversion_cop <= 0) return <Sello>Orgánica</Sello>
  return c.roas_bajo_umbral ? <Sello tono="peligro">Bajo umbral</Sello> : <Sello tono="ok">Cumple</Sello>
}

function DetalleCampana({ c, u, recorte, alCerrar }: { c: CampanaPanel | null; u: Umbrales; recorte: number; alCerrar: () => void }) {
  if (!c) return null
  const pagada = c.inversion_cop > 0
  const etapas: [string, number][] = [['Alcance', c.alcance], ['Clics', c.clics], ['Mensajes', c.mensajes], ['Cotizaciones', c.cotizaciones], ['Ventas', c.ventas]]
  const max = Math.max(1, c.alcance)
  return (
    <Modal abierto ancho="lg" alCerrar={alCerrar}
      titulo={<span className="flex flex-wrap items-center gap-2">{c.campana_id} {estadoCampana(c)}{c.es_lanzamiento && <Sello tono="aviso">Lanzamiento</Sello>}</span>}
      subtitulo={`${c.nombre} · ${c.canal} · enlace ${c.codigo_enlace}`}
    >
      <div className="space-y-4">
        <FilaKpis>
          <Kpi titulo="ROAS" valor={roasTxt(c.roas)} tono={pagada ? (c.roas_bajo_umbral ? 'peligro' : 'ok') : undefined} detalle={`Umbral ${roasTxt(u.roas_umbral_minimo)}`} />
          <Kpi titulo="Costo por venta" valor={pagada ? cop(c.costo_por_venta_cop) : '—'} tono={c.supera_costo_max ? 'peligro' : undefined} detalle={`Máximo ${cop(u.costo_max_por_venta_cop)}`} />
          <Kpi titulo="Inversión" valor={pagada ? cop(c.inversion_cop) : 'Sin pauta'} />
          <Kpi titulo="Valor vendido" valor={cop(c.valor_ventas_cop)} detalle={plural(c.ventas, 'venta', 'ventas')} />
        </FilaKpis>
        <div className="grid gap-6 md:grid-cols-2">
          <div>
            <h3 className="mb-2 text-xs font-semibold text-suave uppercase">Embudo de la campaña</h3>
            <ol className="space-y-2">
              {etapas.map(([nombre, valor]) => (
                <li key={nombre} className="text-sm">
                  <div className="flex justify-between"><span>{nombre}</span><strong className="tabular-nums">{num(valor)}</strong></div>
                  <BarraAvance pct={Math.max(1.5, (valor * 100) / max)} tono="senal" delgada />
                </li>
              ))}
            </ol>
          </div>
          <div className="space-y-4">
            <div>
              <h3 className="mb-1 text-xs font-semibold text-suave uppercase">Rendimiento</h3>
              <ListaDatos columnas={1} filas={[
                ['CTR', pct(c.ctr_pct, 2)],
                ['Cierre de cotizaciones', pct(c.tasa_cierre_pct)],
                ['Solicitudes en la tienda', `${num(c.solicitudes_mvp)}${c.valor_mvp_cop > 0 ? ` · ${cop(c.valor_mvp_cop)}` : ''}`],
              ]} />
            </div>
            {pagada && (
              <div>
                <h3 className="mb-1 text-xs font-semibold text-suave uppercase">Con −{recorte} % de inversión</h3>
                <ListaDatos columnas={1} filas={[
                  ['Inversión', cop(c.escenario_recorte.inversion_cop)],
                  ['ROAS', roasTxt(c.escenario_recorte.roas)],
                  ['Costo por venta', cop(c.escenario_recorte.costo_por_venta_cop)],
                  ['Ventas', num(c.escenario_recorte.ventas)],
                ]} />
              </div>
            )}
          </div>
        </div>
        {c.nota && <p className="rounded-md bg-papel p-3 text-sm">{c.nota}</p>}
      </div>
    </Modal>
  )
}

export default function Marketing({ datos, recargar }: PropsPestana) {
  const [vista, setVista] = useVista(VISTAS)
  const [recorte, setRecorte] = useState(20)
  const [segmento, setSegmento] = useState('todos')
  const [palanca, setPalanca] = useState('aversion_perdida_sla')
  const [busqueda, setBusqueda] = useState('')
  const [abierta, setAbierta] = useState<CampanaPanel | null>(null)
  const [confirmar, setConfirmar] = useState(false)
  const [enviando, setEnviando] = useState(false)
  const [errorEnvio, setErrorEnvio] = useState('')
  const notificar = useNotificar()

  const p = useMemo(
    () => panelMarketing(datos, { recorteInversionPct: recorte, segmento, palanca }),
    [datos, recorte, segmento, palanca],
  )
  const { resumen_pauta: r, simulacion_recorte: s, umbrales: u, psicologia_consumidor: psi } = p
  const etapasEmbudo = [
    { nombre: 'Alcance', valor: p.embudo.alcance, friccion: psi.etapas_friccion[0] },
    { nombre: 'Clics', valor: p.embudo.clics, friccion: psi.etapas_friccion[1] },
    { nombre: 'Mensajes', valor: p.embudo.mensajes, friccion: psi.etapas_friccion[2] },
    { nombre: 'Cotizaciones', valor: p.embudo.cotizaciones, friccion: psi.etapas_friccion[3] },
    { nombre: 'Ventas', valor: p.embudo.ventas, friccion: undefined },
  ]
  const maxEmbudo = Math.max(1, p.embudo.alcance)
  const maxGatillo = Math.max(1, ...psi.rendimiento_por_gatillo.map((g) => g.alcance_promedio))
  const campanas = p.campanas.filter((c) => !busqueda || contiene(`${c.campana_id} ${c.nombre} ${c.canal}`, busqueda))

  const alertarMake = async () => {
    setEnviando(true)
    setErrorEnvio('')
    const res = await avisarMake('roas')
    setEnviando(false)
    if (!res.ok) return setErrorEnvio(res.error)
    setConfirmar(false)
    notificar({
      tipo: res.datos.fallidos > 0 ? 'error' : res.datos.enviados === 0 ? 'info' : 'ok',
      texto: res.datos.enviados === 0
        ? 'Ninguna campaña está bajo el umbral: no se envió aviso.'
        : `${res.datos.enviados === 1 ? 'Se envió' : 'Se enviaron'} ${plural(res.datos.enviados, 'aviso', 'avisos')} ${res.datos.destino === 'make' ? 'a Make' : 'al receptor local de prueba'}${res.datos.fallidos ? ` (${plural(res.datos.fallidos, 'falló', 'fallaron')})` : ''}.`,
    })
    await recargar()
  }

  return (
    <>
      <BarraVista
        acciones={
          <button type="button" className="btn-secundario btn-compacto" onClick={() => { setErrorEnvio(''); setConfirmar(true) }}>
            <Icono nombre="enviar" /> Avisar a Make
            {p.alertas_roas.length > 0 && <span className="rounded-full bg-peligro-fondo px-1.5 text-xs text-peligro tabular-nums">{p.alertas_roas.length}</span>}
          </button>
        }
      >
        <Segmentos etiqueta="Vista de marketing" valor={vista} alCambiar={setVista} opciones={[
          { id: 'resumen', texto: 'Resumen' },
          { id: 'campanas', texto: `Campañas ${p.campanas.length}` },
          { id: 'embudo', texto: 'Embudo y gatillos' },
          { id: 'audiencias', texto: 'Audiencias' },
        ]} />
      </BarraVista>

      {vista !== 'audiencias' && (
        <div className="tarjeta flex flex-wrap items-end gap-x-5 gap-y-3 px-4 py-3">
          <div className="w-full sm:w-52">
            <label className="mb-1 flex justify-between text-xs font-semibold text-suave" htmlFor="mk-recorte">
              <span>Recorte de inversión</span><span className="text-tinta tabular-nums">−{recorte} %</span>
            </label>
            <input id="mk-recorte" type="range" min={0} max={50} step={5} value={recorte} onChange={(e) => setRecorte(Number(e.target.value))} className="w-full accent-senal" />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-suave" htmlFor="mk-segmento">Segmento</label>
            <select id="mk-segmento" className={selectorCompacto} value={segmento} onChange={(e) => setSegmento(e.target.value)}>
              <option value="todos">Todos</option>
              <option value="taller">Talleres</option>
              <option value="particular">Particulares</option>
            </select>
          </div>
          <div className="min-w-0 flex-1">
            <label className="mb-1 block text-xs font-semibold text-suave" htmlFor="mk-palanca">Palanca de conversión</label>
            <select id="mk-palanca" className={`${selectorCompacto} max-w-full`} value={palanca} onChange={(e) => setPalanca(e.target.value)} title={p.palanca_activa.descripcion}>
              {Object.values(PALANCAS).map((x) => <option key={x.id} value={x.id}>{x.nombre} (×{x.factor_conversion.toLocaleString('es-CO')})</option>)}
            </select>
          </div>
        </div>
      )}

      {vista === 'resumen' && (
        <>
          <FilaKpis>
            <Kpi titulo="Inversión en pauta" valor={cop(r.inversion_total_cop)} detalle={plural(r.campanas_con_roas, 'campaña paga', 'campañas pagas')} />
            <Kpi titulo="ROAS global" valor={roasTxt(r.roas_global)} tono={r.roas_global < u.roas_umbral_minimo ? 'peligro' : 'ok'} detalle={`Umbral ${roasTxt(u.roas_umbral_minimo)}`} />
            <Kpi titulo="Costo por venta" valor={cop(r.costo_por_venta_global_cop)} tono={r.costo_por_venta_global_cop > u.costo_max_por_venta_cop ? 'peligro' : 'ok'} detalle={`Máximo ${cop(u.costo_max_por_venta_cop)}`} />
            <Kpi titulo="Ventas por pauta" valor={num(r.ventas_pauta)} detalle={cop(r.valor_ventas_pauta_cop)} />
            <Kpi titulo={`Inversión con −${recorte} %`} valor={cop(s.inversion_total_cop)} detalle={`Ahorro ${cop(s.ahorro_inversion_cop)}`} />
            <Kpi titulo="ROAS proyectado" valor={roasTxt(s.roas_proyectado)} tono={s.roas_proyectado < u.roas_umbral_minimo ? 'peligro' : 'ok'}
              detalle={s.roas_proyectado < u.roas_umbral_minimo ? 'Bajo el umbral' : 'Sobre el umbral'}
              extra={<ArcoRoas className="h-12 w-[5.5rem]" base={r.roas_global} proyectado={s.roas_proyectado} umbral={u.roas_umbral_minimo} />} />
            <Kpi titulo="Costo por venta proyectado" valor={cop(s.costo_por_venta_cop)} tono={s.costo_por_venta_cop > u.costo_max_por_venta_cop ? 'peligro' : 'ok'} />
            <Kpi titulo="Ventas proyectadas" valor={num(s.ventas_proyectadas)} detalle={cop(s.valor_ventas_proyectado_cop)} />
          </FilaKpis>

          <div className="grid gap-4 xl:grid-cols-3">
            <Panel className="xl:col-span-2" titulo="Matriz ROAS frente a costo por venta" detalle={`Arriba a la izquierda conviene escalar; abajo a la derecha, Make avisa. Línea punteada: con −${recorte} %.`}>
              <MatrizRoasCpa campanas={p.campanas} umbrales={u} recorte={recorte} />
            </Panel>
            <Panel relleno={false} titulo="Alertas de ROAS" detalle={`Campañas pagas bajo ${roasTxt(u.roas_umbral_minimo)}`}>
              {p.alertas_roas.length === 0 ? <Vacio>Ninguna campaña pagada está bajo el umbral.</Vacio> : (
                <ul className="divide-y divide-linea">
                  {p.alertas_roas.map((a) => (
                    <li key={a.campana_id}>
                      <button type="button" className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left hover:bg-papel/70"
                        onClick={() => setAbierta(p.campanas.find((c) => c.campana_id === a.campana_id) ?? null)}>
                        <span className="min-w-0">
                          <strong className="block text-sm">{a.campana_id}</strong>
                          <span className="block truncate text-xs text-suave">{a.nombre} · costo por venta {cop(a.costo_por_venta_cop)}</span>
                        </span>
                        <Sello tono="peligro">{roasTxt(a.roas)}</Sello>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </Panel>
          </div>
        </>
      )}

      {vista === 'campanas' && (
        <Panel relleno={false} titulo="Campañas" detalle="Selecciona una campaña para ver su embudo y el escenario."
          acciones={<Buscador valor={busqueda} alCambiar={setBusqueda} etiqueta="Buscar campaña" />}>
          {campanas.length === 0 ? <Vacio>Ninguna campaña coincide con la búsqueda.</Vacio> : (
            <Tabla minimo="56rem" columnas={[
              { texto: 'Campaña' }, { texto: 'Canal' }, { texto: 'Inversión', derecha: true }, { texto: 'ROAS', derecha: true },
              { texto: 'Costo por venta', derecha: true }, { texto: 'Ventas', derecha: true }, { texto: 'En tienda', derecha: true },
              { texto: `ROAS −${recorte} %`, derecha: true }, { texto: 'Estado' },
            ]}>
              {campanas.map((c) => (
                <Fila key={c.campana_id} alAbrir={() => setAbierta(c)}>
                  <td className={celda}>
                    <BotonFila alAbrir={() => setAbierta(c)}>{c.campana_id}</BotonFila>
                    <div className="max-w-56 truncate text-xs text-suave">{c.nombre}</div>
                  </td>
                  <td className={celda}>{c.canal}</td>
                  <td className={celdaNum}>{c.inversion_cop > 0 ? cop(c.inversion_cop) : '—'}</td>
                  <td className={`${celdaNum} ${c.roas_bajo_umbral ? 'font-semibold text-peligro' : ''}`}>{roasTxt(c.roas)}</td>
                  <td className={`${celdaNum} ${c.supera_costo_max ? 'font-semibold text-peligro' : ''}`}>{c.inversion_cop > 0 ? cop(c.costo_por_venta_cop) : '—'}</td>
                  <td className={celdaNum}>{num(c.ventas)}</td>
                  <td className={celdaNum}>{num(c.solicitudes_mvp)}</td>
                  <td className={celdaNum}>{roasTxt(c.escenario_recorte.roas)}</td>
                  <td className={celda}>{estadoCampana(c)}</td>
                </Fila>
              ))}
            </Tabla>
          )}
        </Panel>
      )}

      {vista === 'embudo' && (
        <div className="grid gap-4 xl:grid-cols-2">
          <Panel titulo="Embudo y fricción" detalle={`${num(p.embudo.alcance)} de alcance → ${num(p.embudo.ventas)} ventas (${cop(p.embudo.valor_ventas_cop)})`}>
            <ol className="space-y-4">
              {etapasEmbudo.map((e, i) => (
                <li key={e.nombre}>
                  <div className="mb-1 flex flex-wrap items-center justify-between gap-2 text-sm">
                    <span className="font-semibold">{i + 1}. {e.nombre}: {num(e.valor)}</span>
                    {e.friccion && <span className="text-xs text-suave">pasa: <strong className="text-tinta">{pct(e.friccion.conversion_pct, 2)}</strong></span>}
                  </div>
                  <BarraAvance pct={Math.max(2, (e.valor * 100) / maxEmbudo)} tono="senal" />
                  {e.friccion && (
                    <p className="mt-1 text-xs text-suave">
                      <strong className="text-grafito">Fricción:</strong> {e.friccion.diagnostico_psicologico} <strong className="text-grafito">Antídoto:</strong> {e.friccion.antidoto}
                    </p>
                  )}
                </li>
              ))}
            </ol>
          </Panel>

          <Panel relleno={false} titulo="Rendimiento por gatillo" detalle={`${psi.total_publicaciones_analizadas} publicaciones, de mayor a menor alcance.`}>
            <Tabla minimo="30rem" columnas={[
              { texto: 'Gatillo' }, { texto: 'Piezas', derecha: true }, { texto: 'Alcance', derecha: true }, { texto: 'CTR', derecha: true }, { texto: 'DMs/mil', derecha: true },
            ]}>
              {psi.rendimiento_por_gatillo.map((g) => (
                <Fila key={g.gatillo}>
                  <td className={celda}>
                    <span className="font-semibold" title={`“${g.ejemplo}”`}>{g.gatillo}</span>
                    <div className="mt-1 max-w-48"><BarraAvance pct={(g.alcance_promedio * 100) / maxGatillo} tono={g.gatillo.startsWith('Genérico') ? 'suave' : 'asesor'} delgada /></div>
                  </td>
                  <td className={celdaNum}>{g.piezas}</td>
                  <td className={celdaNum}>{num(g.alcance_promedio)}</td>
                  <td className={celdaNum}>{pct(g.ctr_pct, 2)}</td>
                  <td className={celdaNum}>{g.dms_por_mil.toLocaleString('es-CO')}</td>
                </Fila>
              ))}
            </Tabla>
          </Panel>
        </div>
      )}

      {vista === 'audiencias' && (
        <div className="grid gap-4 md:grid-cols-2">
          {Object.values(PERFILES).map((perfil) => (
            <Panel key={perfil.segmento} titulo={perfil.titulo} detalle={perfil.motivacion_central}>
              <div className="space-y-3 text-sm">
                <div>
                  <h3 className="text-xs font-semibold text-suave uppercase">Sesgos activos</h3>
                  <ul className="mt-1 list-disc pl-5">{perfil.sesgos_activos.map((x) => <li key={x}>{x}</li>)}</ul>
                </div>
                <div>
                  <h3 className="text-xs font-semibold text-suave uppercase">Barreras</h3>
                  <ul className="mt-1 list-disc pl-5">{perfil.barreras_mentales.map((x) => <li key={x}>{x}</li>)}</ul>
                </div>
                <p className="rounded-md bg-papel p-2"><strong>Gatillo ganador:</strong> {perfil.gatillo_ganador}</p>
              </div>
            </Panel>
          ))}
        </div>
      )}

      <DetalleCampana c={abierta} u={u} recorte={recorte} alCerrar={() => setAbierta(null)} />

      <Confirmar
        abierto={confirmar}
        titulo="Avisar a Make"
        textoConfirmar="Enviar avisos"
        ocupado={enviando}
        error={errorEnvio}
        alConfirmar={() => void alertarMake()}
        alCerrar={() => setConfirmar(false)}
      >
        <p>Se envía un aviso por cada campaña paga con ROAS bajo {roasTxt(u.roas_umbral_minimo)}. Si falta la URL de Make, va al receptor local de prueba.</p>
        {p.alertas_roas.length === 0
          ? <p className="text-suave">Hoy ninguna campaña está bajo el umbral: no se enviará nada.</p>
          : (
            <ul className="space-y-1">
              {p.alertas_roas.map((a) => (
                <li key={a.campana_id} className="flex justify-between gap-2"><span><strong>{a.campana_id}</strong> {a.nombre}</span><span className="tabular-nums">{roasTxt(a.roas)}</span></li>
              ))}
            </ul>
          )}
      </Confirmar>
    </>
  )
}

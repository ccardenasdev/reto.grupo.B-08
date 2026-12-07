import { useCallback, useEffect, useState } from 'react'
import { cop, fecha, mensajeError } from '../../../lib/formato'
import {
  aCsv, descargarCsv, ESTADOS_PAGO, filtrosLimpios, METODOS_PAGO, NOMBRE_ESTADO, NOMBRE_METODO,
  type DetallePago, type FiltrosPagos, type Granularidad, type ListaPagos, type PuntoSerie, type ResumenPasarela,
} from '../../../lib/negocio/pasarela'
import { supabase } from '../../../lib/supabase'
import {
  Aviso, BarraVista, BotonFila, Buscador, celda, celdaNum, Confirmar, Fila, FilaKpis, Icono, Kpi, ListaDatos, Modal, Panel,
  pct, plural, Segmentos, selectorCompacto, Sello, Tabla, useNotificar, Vacio, type Tono,
} from './comun'
import { BarraAvance } from './graficos'
import type { PropsPestana } from './Negocio'

// Pasarela de pagos Carsystem Pay: indicadores, historial de transacciones, detalle con su historial de
// estados y acciones sobre pagos pendientes. Todo pasa por funciones de la base que exigen gerencia o dueño.

const POR_PAGINA = 15
const TONO_ESTADO: Record<string, Tono> = {
  APROBADO: 'ok', RECHAZADO: 'peligro', PENDIENTE: 'aviso', EN_PROCESO: 'asesor', CANCELADO: 'neutro', ERROR: 'peligro',
}
const ms = (n: number | null | undefined) => (n === null || n === undefined ? '—' : `${n.toLocaleString('es-CO')} ms`)

function EstadoPago({ estado }: { estado: string }) {
  return <Sello tono={TONO_ESTADO[estado] ?? 'neutro'}>{NOMBRE_ESTADO[estado] ?? estado}</Sello>
}

// ——— Serie por periodo ——————————————————————————————————————————————————————————————

const SERIES = [
  { clave: 'aprobados', nombre: 'Aprobados', punto: 'bg-ok' },
  { clave: 'rechazados', nombre: 'Rechazados', punto: 'bg-peligro' },
  { clave: 'pendientes', nombre: 'Pendientes', punto: 'bg-aviso' },
  { clave: 'otros', nombre: 'Otros (en proceso, cancelados, error)', punto: 'bg-suave' },
] as const

const etiquetaPeriodo = (p: string, g: Granularidad) => {
  const d = new Date(`${p}T12:00:00`)
  if (g === 'mes') return d.toLocaleDateString('es-CO', { month: 'short', year: '2-digit' })
  return d.toLocaleDateString('es-CO', { day: 'numeric', month: 'short' })
}

/** Barras apiladas por periodo. Cada barra se describe al pasar el cursor o el foco, y para el lector de pantalla. */
function SeriePagos({ serie, granularidad }: { serie: PuntoSerie[]; granularidad: Granularidad }) {
  const [activo, setActivo] = useState<number | null>(null)
  if (serie.length === 0) return <Vacio>No hay transacciones en el periodo.</Vacio>
  const puntos = serie.slice(-31)
  const max = Math.max(...puntos.map((p) => p.total), 1)
  const valores = (p: PuntoSerie) => ({
    aprobados: p.aprobados, rechazados: p.rechazados, pendientes: p.pendientes,
    otros: Math.max(0, p.total - p.aprobados - p.rechazados - p.pendientes),
  })
  const detalle = (p: PuntoSerie) =>
    `${etiquetaPeriodo(p.periodo, granularidad)}: ${plural(p.total, 'transacción', 'transacciones')}, ${p.aprobados} aprobadas, ${p.rechazados} rechazadas, ${p.pendientes} pendientes, ${cop(p.valor_aprobado)} aprobados`
  const marcas = Math.max(1, Math.ceil(puntos.length / 6))
  const actual = activo === null ? null : puntos[activo]

  return (
    <div>
      <ul className="mb-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-suave" aria-label="Leyenda">
        {SERIES.map((s) => (
          <li key={s.clave} className="flex items-center gap-1.5"><span aria-hidden="true" className={`size-2.5 rounded-sm ${s.punto}`} />{s.nombre}</li>
        ))}
      </ul>
      <div className="relative flex gap-2">
        <div aria-hidden="true" className="flex h-40 flex-col justify-between text-right text-xs text-suave tabular-nums">
          <span>{max.toLocaleString('es-CO')}</span>
          <span>{Math.round(max / 2).toLocaleString('es-CO')}</span>
          <span>0</span>
        </div>
        <div className="min-w-0 flex-1">
          <div className="relative h-40 border-b border-linea" onMouseLeave={() => setActivo(null)}>
            <div aria-hidden="true" className="absolute inset-x-0 top-0 border-t border-dashed border-linea" />
            <div aria-hidden="true" className="absolute inset-x-0 top-1/2 border-t border-dashed border-linea" />
            <ul className="relative flex h-full items-end gap-0.5" aria-label={`Transacciones por ${granularidad}`}>
              {puntos.map((p, i) => {
                const v = valores(p)
                return (
                  <li
                    key={p.periodo}
                    tabIndex={0}
                    aria-label={detalle(p)}
                    title={detalle(p)}
                    onMouseEnter={() => setActivo(i)}
                    onFocus={() => setActivo(i)}
                    onBlur={() => setActivo(null)}
                    className={`flex h-full min-w-0 flex-1 flex-col items-center justify-end rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-grafito ${activo === i ? 'bg-papel' : ''}`}
                  >
                    {/* 2 px entre segmentos para distinguirlos sin depender solo del color. */}
                    <div className="flex w-full max-w-7 flex-col-reverse gap-0.5" style={{ height: `${(p.total / max) * 100}%` }}>
                      {SERIES.map((s) => v[s.clave] > 0 && (
                        <div key={s.clave} className={`w-full first:rounded-b-none last:rounded-t ${s.punto}`} style={{ flexGrow: v[s.clave], flexBasis: 0 }} />
                      ))}
                    </div>
                  </li>
                )
              })}
            </ul>
          </div>
          <div aria-hidden="true" className="mt-1 flex gap-0.5 text-xs text-suave">
            {puntos.map((p, i) => (
              <span key={p.periodo} className="min-w-0 flex-1 overflow-visible text-center whitespace-nowrap">{i % marcas === 0 ? etiquetaPeriodo(p.periodo, granularidad) : ''}</span>
            ))}
          </div>
        </div>
      </div>
      <p className="mt-2 min-h-5 text-xs text-suave" aria-live="polite">{actual ? detalle(actual) : 'Pasa el cursor o el foco por una barra para ver el detalle.'}</p>
    </div>
  )
}

// ——— Detalle ————————————————————————————————————————————————————————————————————

type Accion = { tipo: 'aprobar' | 'rechazar' | 'cancelar'; titulo: string; texto: string; boton: string }
const ACCIONES: Accion[] = [
  { tipo: 'aprobar', titulo: 'Confirmar el pago como aprobado', boton: 'Marcar aprobado', texto: 'Simula la confirmación del banco. El pago queda aprobado y, si es un pedido de la tienda, el pedido también.' },
  { tipo: 'rechazar', titulo: 'Confirmar el pago como rechazado', boton: 'Marcar rechazado', texto: 'Simula que el banco rechazó el pago. Si es un pedido de la tienda, el pedido queda con el pago rechazado.' },
  { tipo: 'cancelar', titulo: 'Cancelar el pago pendiente', boton: 'Cancelar pago', texto: 'El pago se cancela y no se podrá cobrar. Si es un pedido de la tienda, el pedido queda con el pago rechazado.' },
]

function DetalleTransaccion({ id, alCerrar, alCambiar }: { id: string; alCerrar: () => void; alCambiar: () => void }) {
  const notificar = useNotificar()
  const [d, setD] = useState<DetallePago | null>(null)
  const [error, setError] = useState('')
  const [accion, setAccion] = useState<Accion | null>(null)
  const [ocupado, setOcupado] = useState(false)
  const [errorAccion, setErrorAccion] = useState('')

  const cargar = useCallback(async () => {
    const { data, error: e } = await supabase.rpc('pasarela_panel_detalle', { p_id: id })
    if (e) setError(mensajeError(e))
    else setD(data as DetallePago)
  }, [id])

  useEffect(() => {
    void cargar()
  }, [cargar])

  const ejecutar = async () => {
    if (!accion) return
    setOcupado(true)
    setErrorAccion('')
    const { error: e } = accion.tipo === 'cancelar'
      ? await supabase.rpc('pasarela_panel_cancelar', { p_id: id })
      : await supabase.rpc('pasarela_panel_confirmar', { p_id: id, p_resultado: accion.tipo === 'aprobar' ? 'APROBADO' : 'RECHAZADO' })
    setOcupado(false)
    if (e) {
      setErrorAccion(mensajeError(e))
      return
    }
    notificar({ tipo: 'ok', texto: accion.tipo === 'cancelar' ? 'Pago cancelado.' : `Pago marcado como ${accion.tipo === 'aprobar' ? 'aprobado' : 'rechazado'}.` })
    setAccion(null)
    await cargar()
    alCambiar()
  }

  return (
    <>
      <Modal
        abierto
        ancho="lg"
        alCerrar={alCerrar}
        titulo={d ? `Pago ${d.referencia_pago}` : 'Detalle del pago'}
        subtitulo={d ? <span className="flex flex-wrap items-center gap-2"><EstadoPago estado={d.estado} /> {d.concepto}</span> : undefined}
        pie={
          <>
            {d?.estado === 'PENDIENTE' && ACCIONES.map((a) => (
              <button key={a.tipo} type="button" className={`${a.tipo === 'aprobar' ? 'btn-primario' : 'btn-secundario'} btn-compacto`} onClick={() => { setErrorAccion(''); setAccion(a) }}>
                {a.boton}
              </button>
            ))}
            <button type="button" className="btn-secundario btn-compacto" onClick={alCerrar}>Cerrar</button>
          </>
        }
      >
        {error && <Aviso tipo="error">{error}</Aviso>}
        {!d && !error && <p className="text-sm text-suave">Cargando…</p>}
        {d && (
          <div className="space-y-5">
            <ListaDatos filas={[
              ['Valor', cop(d.valor)],
              ['Medio de pago', NOMBRE_METODO[d.metodo_pago] ?? d.metodo_pago],
              ['Creado', fecha(d.fecha)],
              ['Procesado', fecha(d.fecha_procesamiento)],
              ['Tiempo de respuesta', ms(d.duracion_ms)],
              ['Código de respuesta', d.codigo_respuesta ?? '—'],
              ['Proveedor', d.proveedor === 'simulator' ? 'Simulador' : d.proveedor],
              ['Id. del proveedor', d.identificador_proveedor ?? '—'],
              ['Cliente', d.cliente.nombre],
              ['Correo', d.cliente.correo.endsWith('@carsystem.invalid') ? 'Sin correo (pedido sin cuenta)' : d.cliente.correo],
              ['Pedido de la tienda', d.pedido ? d.pedido.codigo : 'No'],
              ['Transacción', <span key="tx" className="font-mono text-xs break-all">{d.id_transaccion}</span>],
            ]} />
            {d.mensaje && <p className="rounded-md bg-papel p-3 text-sm">{d.mensaje}</p>}

            <section>
              <h3 className="mb-2 text-sm font-semibold">Historial de estados</h3>
              <ol className="relative space-y-3 border-l-2 border-linea pl-4">
                {d.historial.map((h, i) => (
                  <li key={i} className="relative text-sm">
                    <span aria-hidden="true" className="absolute top-1.5 -left-[1.4rem] size-2.5 rounded-full border-2 border-white bg-grafito" />
                    <div className="flex flex-wrap items-center gap-2">
                      {h.estado_anterior && <><EstadoPago estado={h.estado_anterior} /><Icono nombre="derecha" className="size-3 text-suave" /></>}
                      <EstadoPago estado={h.estado_nuevo} />
                      <span className="text-xs text-suave">{fecha(h.fecha_evento)} · {h.usuario_responsable}</span>
                    </div>
                    <p className="mt-0.5 text-suave">{h.descripcion}</p>
                  </li>
                ))}
              </ol>
            </section>

            {d.idempotencia && (
              <section>
                <h3 className="mb-1 text-sm font-semibold">Idempotencia</h3>
                <p className="mb-2 text-xs text-suave">
                  La misma clave se reutiliza en cada reintento: {plural(d.idempotencia.intentos, 'intento', 'intentos')}, un solo cobro. Estado de la clave: {d.idempotencia.estado.toLowerCase().replace('_', ' ')}.
                </p>
                <Tabla minimo="28rem" columnas={[{ texto: 'Intento' }, { texto: 'Resultado' }, { texto: 'HTTP', derecha: true }, { texto: 'Detalle' }]}>
                  {d.idempotencia.detalle_intentos.map((a) => (
                    <Fila key={a.numero}>
                      <td className={celda}>#{a.numero}</td>
                      <td className={celda}>{a.resultado === 'ERROR_TEMPORAL' ? 'Falla temporal' : NOMBRE_ESTADO[a.resultado] ?? a.resultado}</td>
                      <td className={celdaNum}>{a.codigo_http ?? '—'}</td>
                      <td className={`${celda} text-suave`}>{a.detalle ?? '—'}</td>
                    </Fila>
                  ))}
                </Tabla>
              </section>
            )}
          </div>
        )}
      </Modal>

      <Confirmar
        abierto={accion !== null}
        titulo={accion?.titulo ?? ''}
        textoConfirmar={accion?.boton ?? ''}
        ocupado={ocupado}
        error={errorAccion}
        alConfirmar={() => void ejecutar()}
        alCerrar={() => setAccion(null)}
      >
        <p>{accion?.texto}</p>
        {d && <p className="text-suave">Pago {d.referencia_pago} por {cop(d.valor)}.</p>}
      </Confirmar>
    </>
  )
}

// ——— Vista ——————————————————————————————————————————————————————————————————————

export default function Pagos(_: PropsPestana) {
  const notificar = useNotificar()
  const [filtros, setFiltros] = useState<FiltrosPagos>({})
  const [busqueda, setBusqueda] = useState('')
  const [granularidad, setGranularidad] = useState<Granularidad>('dia')
  const [pagina, setPagina] = useState(1)
  const [resumen, setResumen] = useState<ResumenPasarela | null>(null)
  const [lista, setLista] = useState<ListaPagos | null>(null)
  const [error, setError] = useState('')
  const [cargando, setCargando] = useState(false)
  const [exportando, setExportando] = useState(false)
  const [abierto, setAbierto] = useState<string | null>(null)

  // La referencia se busca al dejar de escribir.
  useEffect(() => {
    const t = setTimeout(() => {
      setFiltros((f) => (f.referencia ?? '') === busqueda.trim() ? f : { ...f, referencia: busqueda.trim() })
      setPagina(1)
    }, 300)
    return () => clearTimeout(t)
  }, [busqueda])

  const cargar = useCallback(async () => {
    setCargando(true)
    const f = filtrosLimpios(filtros)
    const [r, l] = await Promise.all([
      supabase.rpc('pasarela_panel_resumen', { p_filtros: { ...f, granularidad } }),
      supabase.rpc('pasarela_panel_listar', { p_filtros: f, p_pagina: pagina, p_limite: POR_PAGINA }),
    ])
    const e = r.error ?? l.error
    setError(e ? mensajeError(e) : '')
    if (!r.error) setResumen(r.data as ResumenPasarela)
    if (!l.error) setLista(l.data as ListaPagos)
    setCargando(false)
  }, [filtros, granularidad, pagina])

  useEffect(() => {
    void cargar()
  }, [cargar])

  const cambiar = (k: keyof FiltrosPagos, v: string) => {
    setFiltros((f) => ({ ...f, [k]: v }))
    setPagina(1)
  }
  const hayFiltros = Object.keys(filtrosLimpios(filtros)).length > 0

  const exportar = async () => {
    setExportando(true)
    const { data, error: e } = await supabase.rpc('pasarela_panel_exportar', { p_filtros: filtrosLimpios(filtros) })
    setExportando(false)
    if (e) {
      notificar({ tipo: 'error', texto: mensajeError(e) })
      return
    }
    const filas = data as Record<string, unknown>[]
    if (filas.length === 0) {
      notificar({ tipo: 'info', texto: 'No hay transacciones para exportar con estos filtros.' })
      return
    }
    descargarCsv(aCsv(filas), `carsystem-pay-${new Date().toISOString().slice(0, 10)}.csv`)
    notificar({ tipo: 'ok', texto: `Se exportaron ${plural(filas.length, 'transacción', 'transacciones')} sin datos personales.` })
  }

  const k = resumen
  const metodos = k?.por_metodo_pago ?? []
  const maxMetodo = Math.max(...metodos.map((m) => m.total), 1)

  return (
    <div className="space-y-4">
      <BarraVista>
        <label className="flex items-center gap-1.5 text-sm">
          <span className="text-suave">Desde</span>
          <input type="date" className={selectorCompacto} value={filtros.desde ?? ''} max={filtros.hasta || undefined} onChange={(e) => cambiar('desde', e.target.value)} />
        </label>
        <label className="flex items-center gap-1.5 text-sm">
          <span className="text-suave">Hasta</span>
          <input type="date" className={selectorCompacto} value={filtros.hasta ?? ''} min={filtros.desde || undefined} onChange={(e) => cambiar('hasta', e.target.value)} />
        </label>
        <select aria-label="Estado" className={selectorCompacto} value={filtros.estado ?? ''} onChange={(e) => cambiar('estado', e.target.value)}>
          <option value="">Todos los estados</option>
          {ESTADOS_PAGO.map((s) => <option key={s} value={s}>{NOMBRE_ESTADO[s]}</option>)}
        </select>
        <select aria-label="Medio de pago" className={selectorCompacto} value={filtros.metodo_pago ?? ''} onChange={(e) => cambiar('metodo_pago', e.target.value)}>
          <option value="">Todos los medios</option>
          {METODOS_PAGO.map((m) => <option key={m} value={m}>{NOMBRE_METODO[m]}</option>)}
        </select>
        <Buscador valor={busqueda} alCambiar={setBusqueda} etiqueta="Buscar por referencia" />
        {(hayFiltros || busqueda) && (
          <button type="button" className="text-sm font-semibold text-suave underline-offset-2 hover:text-tinta hover:underline" onClick={() => { setFiltros({}); setBusqueda(''); setPagina(1) }}>
            Limpiar filtros
          </button>
        )}
      </BarraVista>

      {error && <Aviso tipo="error">{error}</Aviso>}

      {k && (
        <FilaKpis>
          <Kpi titulo="Transacciones" valor={k.total_transacciones.toLocaleString('es-CO')} detalle={`${cop(k.valor_total_solicitado)} solicitados`} />
          <Kpi titulo="Valor procesado" valor={cop(k.valor_total_procesado)} detalle="Solo pagos aprobados" tono="ok" />
          <Kpi titulo="Tasa de aprobación" valor={pct(k.tasa_aprobacion_pct)} detalle={`${pct(k.tasa_aprobacion_resueltos_pct)} sobre resueltos`} />
          <Kpi titulo="Tiempo promedio" valor={ms(k.tiempo_promedio_procesamiento_ms)} detalle="Respuesta del proveedor" />
          <Kpi titulo="Aprobados" valor={k.aprobados.toLocaleString('es-CO')} tono="ok" />
          <Kpi titulo="Rechazados" valor={k.rechazados.toLocaleString('es-CO')} detalle={pct(k.tasa_rechazo_pct)} tono={k.rechazados > 0 ? 'peligro' : undefined} />
          <Kpi titulo="Pendientes" valor={k.pendientes.toLocaleString('es-CO')} detalle="Esperan confirmación" tono={k.pendientes > 0 ? 'aviso' : undefined} />
          <Kpi titulo="Otros" valor={(k.en_proceso + k.cancelados + k.con_error).toLocaleString('es-CO')} detalle={`${k.cancelados} cancelados · ${k.con_error} con error`} />
        </FilaKpis>
      )}

      {k && (
        <div className="grid gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
          <Panel titulo="Transacciones por periodo" detalle="Últimos 31 periodos con movimiento" acciones={
            <Segmentos etiqueta="Agrupar por" valor={granularidad} alCambiar={setGranularidad} opciones={[
              { id: 'dia', texto: 'Día' }, { id: 'semana', texto: 'Semana' }, { id: 'mes', texto: 'Mes' },
            ]} />
          }>
            <SeriePagos serie={k.serie} granularidad={granularidad} />
          </Panel>
          <Panel titulo="Por medio de pago" detalle="Transacciones y aprobación">
            {metodos.length === 0 ? <Vacio>Sin transacciones.</Vacio> : (
              <ul className="space-y-3">
                {metodos.map((m) => (
                  <li key={m.metodo_pago} className="text-sm">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="font-semibold">{NOMBRE_METODO[m.metodo_pago] ?? m.metodo_pago}</span>
                      <span className="tabular-nums text-suave">{plural(m.total, 'transacción', 'transacciones')}</span>
                    </div>
                    <BarraAvance pct={(m.total / maxMetodo) * 100} tono="asesor" />
                    <p className="mt-0.5 text-xs text-suave">{pct(m.total ? (100 * m.aprobados) / m.total : 0)} aprobadas · {cop(m.valor_aprobado)}</p>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>
      )}

      <Panel relleno={false} titulo="Historial de transacciones" detalle={lista ? plural(lista.total, 'transacción', 'transacciones') : undefined} acciones={
        <>
          {cargando && <span className="text-xs text-suave" role="status">Actualizando…</span>}
          <button type="button" className="btn-secundario btn-compacto gap-2" onClick={() => void exportar()} disabled={exportando} title="Exporta las transacciones filtradas, sin datos personales">
            <Icono nombre="subir" className="size-4 rotate-180" />
            {exportando ? 'Exportando…' : 'Exportar CSV'}
          </button>
        </>
      }>
        {lista && lista.items.length === 0 ? (
          <Vacio>{hayFiltros ? 'Ninguna transacción coincide con los filtros.' : 'Aún no hay pagos. Los pagos en línea de la tienda aparecerán aquí.'}</Vacio>
        ) : (
          <Tabla minimo="52rem" columnas={[
            { texto: 'Referencia' }, { texto: 'Fecha' }, { texto: 'Medio' }, { texto: 'Estado' },
            { texto: 'Valor', derecha: true }, { texto: 'Código' }, { texto: 'Tiempo', derecha: true },
          ]}>
            {lista?.items.map((p) => (
              <Fila key={p.id_transaccion} alAbrir={() => setAbierto(p.id_transaccion)}>
                <td className={celda}><BotonFila alAbrir={() => setAbierto(p.id_transaccion)} etiqueta={`Ver el pago ${p.referencia_pago}`}>{p.referencia_pago}</BotonFila></td>
                <td className={`${celda} whitespace-nowrap text-suave`}>{fecha(p.fecha)}</td>
                <td className={celda}>{NOMBRE_METODO[p.metodo_pago] ?? p.metodo_pago}</td>
                <td className={celda}><EstadoPago estado={p.estado} /></td>
                <td className={celdaNum}>{cop(p.valor)}</td>
                <td className={`${celda} font-mono text-xs`}>{p.codigo_respuesta ?? '—'}</td>
                <td className={celdaNum}>{ms(p.duracion_ms)}</td>
              </Fila>
            ))}
          </Tabla>
        )}
        {lista && lista.paginas > 1 && (
          <nav aria-label="Páginas" className="flex items-center justify-between gap-2 border-t border-linea px-4 py-2 text-sm">
            <button type="button" className="btn-secundario btn-compacto" disabled={pagina <= 1 || cargando} onClick={() => setPagina((p) => p - 1)}>Anterior</button>
            <span className="text-suave">Página {lista.pagina} de {lista.paginas}</span>
            <button type="button" className="btn-secundario btn-compacto" disabled={pagina >= lista.paginas || cargando} onClick={() => setPagina((p) => p + 1)}>Siguiente</button>
          </nav>
        )}
      </Panel>

      <p className="text-xs text-suave">
        Pasarela Carsystem Pay en modo simulador: no se conecta a bancos ni mueve dinero, y no guarda números de tarjeta, claves ni datos de cuenta.
        La exportación no incluye nombre, correo ni teléfono de los clientes.
      </p>

      {abierto && <DetalleTransaccion id={abierto} alCerrar={() => setAbierto(null)} alCambiar={() => void cargar()} />}
    </div>
  )
}

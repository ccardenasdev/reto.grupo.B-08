import { useMemo, useState, type ChangeEvent } from 'react'
import { fecha, mensajeError } from '../../../lib/formato'
import { avisarMake } from '../../../lib/negocio/api'
import { DATASETS_CSV, parsearCsv, PLANTILLAS_CSV, type DatasetCsv } from '../../../lib/negocio/csv'
import type { EventoMake } from '../../../lib/negocio/tipos'
import { supabase } from '../../../lib/supabase'
import {
  Aviso, BarraVista, BotonFila, celda, celdaNum, Confirmar, Fila, FilaKpis, Icono, Kpi, Modal, Panel, plural, Segmentos,
  Sello, Tabla, useNotificar, useVista, Vacio,
} from './comun'
import type { PropsPestana } from './Negocio'

const NOMBRES_DATASET: Record<DatasetCsv, string> = {
  campanas: 'Campañas',
  inventario: 'Inventario (hoja y demanda)',
  pqr: 'PQR',
  base_conocimiento: 'Base de conocimiento',
}
const MAX_FILAS = 500
const MAX_BYTES = 1_000_000
const VISTAS = ['make', 'csv'] as const

const NOMBRE_EVENTO: Record<EventoMake['evento'], string> = {
  seguimiento_sla_vencido: 'Seguimiento vencido',
  alerta_roas_bajo_umbral: 'ROAS bajo umbral',
}
const resumenEvento = (p: Record<string, unknown>) =>
  p.solicitud_codigo ? `${p.solicitud_codigo} · aviso ${p.mensaje_numero}/${p.max_mensajes}` : `${p.campana_id} · ROAS ${p.roas_actual}`
const exitoso = (status: number) => status >= 200 && status < 300

function Make({ datos, recargar, accion, alTerminar }: PropsPestana & { accion: 'sla' | 'roas' | null; alTerminar: () => void }) {
  const [abierto, setAbierto] = useState<EventoMake | null>(null)
  const [enviando, setEnviando] = useState(false)
  const [error, setError] = useState('')
  const notificar = useNotificar()
  const plazo = datos.config.modo_jurado_2min ? 2 : datos.config.plazo_seguimiento_minutos

  const ejecutar = async () => {
    if (!accion) return
    setEnviando(true)
    setError('')
    const r = await avisarMake(accion)
    setEnviando(false)
    if (!r.ok) return setError(r.error)
    alTerminar()
    const destino = r.datos.destino === 'make' ? 'a Make' : 'al receptor local de prueba (falta MAKE_WEBHOOK_URL)'
    notificar(r.datos.enviados === 0
      ? { tipo: 'info', texto: accion === 'sla' ? 'No hay solicitudes con el plazo vencido ni avisos pendientes.' : 'Ninguna campaña está bajo el umbral de ROAS.' }
      : { tipo: r.datos.fallidos > 0 ? 'error' : 'ok', texto: `${r.datos.enviados === 1 ? 'Se envió' : 'Se enviaron'} ${plural(r.datos.enviados, 'aviso', 'avisos')} ${destino}${r.datos.fallidos ? `; ${plural(r.datos.fallidos, 'falló', 'fallaron')}` : ''}.` })
    await recargar()
  }

  return (
    <>
      <FilaKpis>
        <Kpi titulo="Esperan precio" valor={datos.sla_pendientes} tono={datos.sla_pendientes > 0 ? 'aviso' : 'ok'} detalle="Solicitudes abiertas ahora" />
        <Kpi titulo="Plazo de seguimiento" valor={`${plazo} min`} detalle={datos.config.modo_jurado_2min ? 'Modo jurado' : 'Producción'} />
        <Kpi titulo="Avisos por solicitud" valor={`Máx. ${datos.config.max_mensajes_seguimiento}`} detalle="Luego se detiene" />
        <Kpi titulo="Avisos recientes" valor={datos.make_eventos.length} detalle={`${datos.make_eventos.filter((e) => !exitoso(e.http_status)).length} con error`} />
      </FilaKpis>

      <Panel relleno={false} titulo="Últimos avisos" detalle="Selecciona un aviso para ver lo que se envió y la respuesta.">
        {datos.make_eventos.length === 0 ? <Vacio>Todavía no se ha enviado ningún aviso.</Vacio> : (
          <Tabla minimo="44rem" columnas={[{ texto: 'Fecha' }, { texto: 'Evento' }, { texto: 'Detalle' }, { texto: 'Destino' }, { texto: 'Respuesta', derecha: true }]}>
            {datos.make_eventos.map((e) => (
              <Fila key={e.id} alAbrir={() => setAbierto(e)}>
                <td className={`${celda} whitespace-nowrap`}><BotonFila alAbrir={() => setAbierto(e)}>{fecha(e.creado_at)}</BotonFila></td>
                <td className={celda}>{NOMBRE_EVENTO[e.evento] ?? e.evento}</td>
                <td className={`${celda} font-mono text-xs`}>{resumenEvento(e.payload)}</td>
                <td className={celda}>{e.destino === 'make' ? 'Make' : 'Local'} · {e.modo === 'jurado_2min' ? 'jurado' : 'producción'}</td>
                <td className={celdaNum}><Sello tono={exitoso(e.http_status) ? 'ok' : 'peligro'}>{e.http_status}</Sello></td>
              </Fila>
            ))}
          </Tabla>
        )}
      </Panel>

      {abierto && (
        <Modal abierto ancho="lg" alCerrar={() => setAbierto(null)}
          titulo={<span className="flex flex-wrap items-center gap-2">{NOMBRE_EVENTO[abierto.evento] ?? abierto.evento} <Sello tono={exitoso(abierto.http_status) ? 'ok' : 'peligro'}>HTTP {abierto.http_status}</Sello></span>}
          subtitulo={`${fecha(abierto.creado_at)} · ${abierto.destino === 'make' ? 'Make' : 'receptor local'} · ${abierto.modo === 'jurado_2min' ? 'modo jurado' : 'producción'}`}
        >
          <div className="grid gap-4 md:grid-cols-2">
            <div>
              <h3 className="mb-1 text-xs font-semibold text-suave uppercase">Enviado</h3>
              <pre className="max-h-80 overflow-auto rounded-md bg-papel p-3 text-xs">{JSON.stringify(abierto.payload, null, 2)}</pre>
            </div>
            <div>
              <h3 className="mb-1 text-xs font-semibold text-suave uppercase">Respuesta</h3>
              <pre className="max-h-80 overflow-auto rounded-md bg-papel p-3 text-xs">{JSON.stringify(abierto.respuesta, null, 2)}</pre>
            </div>
          </div>
        </Modal>
      )}

      <Confirmar
        abierto={accion !== null}
        titulo={accion === 'sla' ? 'Revisar seguimiento' : 'Revisar ROAS'}
        textoConfirmar="Revisar y enviar"
        ocupado={enviando}
        error={error}
        alConfirmar={() => void ejecutar()}
        alCerrar={() => { setError(''); alTerminar() }}
      >
        {accion === 'sla' ? (
          <p>Se envía un aviso por cada solicitud que lleva más de <strong>{plazo} min</strong> sin precio, con máximo {datos.config.max_mensajes_seguimiento} avisos por solicitud. Hoy esperan precio <strong>{datos.sla_pendientes}</strong>.</p>
        ) : (
          <p>Se envía un aviso por cada campaña paga con ROAS bajo el umbral configurado.</p>
        )}
        <p className="text-suave">Si falta la URL de Make, los avisos van al receptor local de prueba.</p>
      </Confirmar>
    </>
  )
}

function ImportarCsv({ recargar, alCerrar }: Pick<PropsPestana, 'recargar'> & { alCerrar: () => void }) {
  const [dataset, setDataset] = useState<DatasetCsv>('campanas')
  const [texto, setTexto] = useState('')
  const [importando, setImportando] = useState(false)
  const [error, setError] = useState('')
  const notificar = useNotificar()

  const lectura = useMemo(() => parsearCsv(texto, { permitirNombreEntidad: dataset === 'campanas' }), [texto, dataset])
  const columnas = lectura.encabezado.filter((h) => !lectura.excluidas.includes(h))
  const demasiadas = lectura.filas.length > MAX_FILAS
  const listo = lectura.filas.length > 0 && !demasiadas

  const leerArchivo = async (e: ChangeEvent<HTMLInputElement>) => {
    setError('')
    const archivo = e.target.files?.[0]
    if (!archivo) return
    if (archivo.size > MAX_BYTES) return setError('El archivo supera 1 MB.')
    setTexto(await archivo.text())
  }

  const importar = async () => {
    setImportando(true)
    setError('')
    const { data, error: fallo } = await supabase.rpc('negocio_importar_csv', {
      p_dataset: dataset, p_filas: lectura.filas, p_excluidas: lectura.excluidas,
    })
    setImportando(false)
    if (fallo) return setError(`${mensajeError(fallo)} Si una fila es inválida no se importa ninguna.`)
    const r = data as { filas_importadas: number }
    notificar({ tipo: 'ok', texto: `${r.filas_importadas === 1 ? 'Se importó' : 'Se importaron'} ${plural(r.filas_importadas, 'fila', 'filas')} de ${NOMBRES_DATASET[dataset].toLowerCase()}.` })
    alCerrar()
    await recargar()
  }

  return (
    <Modal abierto ancho="lg" titulo="Importar CSV" subtitulo="Las columnas con datos personales se descartan en tu navegador antes de enviar."
      alCerrar={() => !importando && alCerrar()}
      pie={
        <>
          <button type="button" className="btn-secundario btn-compacto" onClick={alCerrar} disabled={importando}>Cancelar</button>
          <button type="button" className="btn-primario btn-compacto" onClick={() => void importar()} disabled={importando || !listo}>
            {importando ? 'Importando…' : listo ? `Importar ${plural(lectura.filas.length, 'fila', 'filas')}` : 'Importar'}
          </button>
        </>
      }
    >
      <div className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="etiqueta" htmlFor="csv-dataset">Tipo de datos</label>
            <select id="csv-dataset" data-autofocus className="campo" value={dataset} onChange={(e) => setDataset(e.target.value as DatasetCsv)}>
              {DATASETS_CSV.map((d) => <option key={d} value={d}>{NOMBRES_DATASET[d]}</option>)}
            </select>
          </div>
          <div>
            <label className="etiqueta" htmlFor="csv-archivo">Archivo CSV (máx. 1 MB)</label>
            <input id="csv-archivo" type="file" accept=".csv,text/csv" className="campo text-sm" onChange={leerArchivo} />
          </div>
        </div>
        <p className="text-xs text-suave">
          Columnas esperadas: <code className="break-all">{PLANTILLAS_CSV[dataset]}</code>
          {dataset === 'inventario' && '. El stock físico no se importa: solo cambia con movimientos de bodega.'}
        </p>
        <div>
          <label className="etiqueta" htmlFor="csv-texto">O pega el contenido</label>
          <textarea id="csv-texto" className="campo min-h-28 font-mono text-xs" value={texto} onChange={(e) => setTexto(e.target.value)} placeholder={PLANTILLAS_CSV[dataset]} />
        </div>

        {texto.trim() && (
          <div className="space-y-2">
            <p className="text-sm"><strong>{plural(lectura.filas.length, 'fila', 'filas')}</strong> · {columnas.length} columnas</p>
            {lectura.excluidas.length > 0 && <Aviso tipo="info">Se descartan por datos personales: {lectura.excluidas.join(', ')}.</Aviso>}
            {demasiadas && <Aviso tipo="error">Máximo {MAX_FILAS} filas por importación.</Aviso>}
            {lectura.filas.length > 0 && (
              <div className="rounded-md border border-linea">
                <p className="border-b border-linea bg-papel/70 px-3 py-1.5 text-xs font-semibold text-suave uppercase">Vista previa · primeras {Math.min(5, lectura.filas.length)}</p>
                <div className="max-h-56 overflow-auto">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="border-b border-linea text-left text-suave">
                        {columnas.map((c) => <th key={c} scope="col" className="px-2 py-1.5 font-semibold whitespace-nowrap">{c}</th>)}
                      </tr>
                    </thead>
                    <tbody>
                      {lectura.filas.slice(0, 5).map((f, i) => (
                        <tr key={i} className="border-b border-linea last:border-0">
                          {columnas.map((c) => <td key={c} className="max-w-48 truncate px-2 py-1.5">{String(f[c] ?? '')}</td>)}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        )}
        {error && <Aviso tipo="error">{error}</Aviso>}
      </div>
    </Modal>
  )
}

export default function Integraciones(props: PropsPestana) {
  const { datos } = props
  const [vista, setVista] = useVista(VISTAS)
  const [accion, setAccion] = useState<'sla' | 'roas' | null>(null)
  const [importar, setImportar] = useState(false)

  return (
    <>
      <BarraVista
        acciones={vista === 'make' ? (
          <>
            <button type="button" className="btn-secundario btn-compacto" onClick={() => setAccion('roas')}>Revisar ROAS</button>
            <button type="button" className="btn-primario btn-compacto" onClick={() => setAccion('sla')}><Icono nombre="enviar" /> Revisar seguimiento</button>
          </>
        ) : (
          <button type="button" className="btn-primario btn-compacto" onClick={() => setImportar(true)}><Icono nombre="subir" /> Importar CSV</button>
        )}
      >
        <Segmentos etiqueta="Vista de integraciones" valor={vista} alCambiar={setVista} opciones={[
          { id: 'make', texto: 'Avisos a Make' },
          { id: 'csv', texto: `Importaciones CSV ${datos.csv_importaciones.length}` },
        ]} />
      </BarraVista>

      {vista === 'make' ? <Make {...props} accion={accion} alTerminar={() => setAccion(null)} /> : (
        <Panel relleno={false} titulo="Importaciones recientes" detalle="Si una fila es inválida no se importa ninguna.">
          {datos.csv_importaciones.length === 0 ? (
            <div className="px-4 py-8 text-center">
              <p className="text-sm text-suave">Todavía no hay importaciones.</p>
              <button type="button" className="btn-secundario btn-compacto mt-3" onClick={() => setImportar(true)}><Icono nombre="subir" /> Importar el primer CSV</button>
            </div>
          ) : (
            <Tabla minimo="36rem" columnas={[{ texto: 'Fecha' }, { texto: 'Tipo' }, { texto: 'Filas', derecha: true }, { texto: 'Columnas descartadas' }]}>
              {datos.csv_importaciones.map((i) => (
                <Fila key={i.id}>
                  <td className={`${celda} whitespace-nowrap`}>{fecha(i.creado_at)}</td>
                  <td className={celda}>{NOMBRES_DATASET[i.dataset as DatasetCsv] ?? i.dataset}</td>
                  <td className={celdaNum}>{i.filas_importadas}</td>
                  <td className={celda}>{i.columnas_excluidas.length ? <span className="flex flex-wrap gap-1">{i.columnas_excluidas.map((c) => <Sello key={c}>{c}</Sello>)}</span> : '—'}</td>
                </Fila>
              ))}
            </Tabla>
          )}
        </Panel>
      )}

      {importar && <ImportarCsv recargar={props.recargar} alCerrar={() => setImportar(false)} />}
    </>
  )
}

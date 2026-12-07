import { useState, type FormEvent } from 'react'
import { mensajeError } from '../../../lib/formato'
import { consultarAsistente, evaluarPrecisionPqr, suiteAtaques } from '../../../lib/negocio/ia'
import type { ArticuloKb, VersionGemini } from '../../../lib/negocio/tipos'
import { supabase } from '../../../lib/supabase'
import {
  Aviso, BarraVista, BotonFila, Buscador, celda, Confirmar, contiene, Fila, Icono, ListaDatos, Modal, Panel, pct, Segmentos,
  selectorCompacto, Sello, Tabla, useNotificar, useVista, Vacio,
} from './comun'
import { BarraAvance } from './graficos'
import type { PropsPestana } from './Negocio'

const REGLAS = ['estandar', 'taller_estandar', 'taller_credito_mayorista', 'particular_una_compra', 'particular_bienvenida', 'particular_inauguracion']
const VISTAS = ['asistente', 'evaluacion', 'instrucciones', 'ab', 'kb'] as const

function Asistente({ datos }: Pick<PropsPestana, 'datos'>) {
  const [pregunta, setPregunta] = useState('')
  const [regla, setRegla] = useState('estandar')
  const [sku, setSku] = useState('')
  const [tipo, setTipo] = useState('')
  const [r, setR] = useState<ReturnType<typeof consultarAsistente> | null>(null)
  const [verConsulta, setVerConsulta] = useState(false)

  const enviar = (e: FormEvent) => {
    e.preventDefault()
    setR(consultarAsistente(datos, {
      pregunta, regla,
      expediente: { ...(sku ? { sku } : {}), ...(tipo ? { tipo_cliente: tipo } : {}) },
    }))
  }

  return (
    <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
      <Panel titulo="Consulta" detalle="Sin datos personales; no envía nada a Gemini.">
        <form onSubmit={enviar} className="space-y-3">
          <div>
            <label className="etiqueta" htmlFor="ia-pregunta">Pregunta del cliente</label>
            <textarea id="ia-pregunta" className="campo min-h-24" maxLength={500} required value={pregunta} onChange={(e) => setPregunta(e.target.value)} placeholder="¿Atienden los sábados después del cierre?" />
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label className="etiqueta" htmlFor="ia-regla">Regla</label>
              <select id="ia-regla" className="campo" value={regla} onChange={(e) => setRegla(e.target.value)}>
                {REGLAS.map((x) => <option key={x} value={x}>{x}</option>)}
              </select>
            </div>
            <div>
              <label className="etiqueta" htmlFor="ia-sku">Producto</label>
              <select id="ia-sku" className="campo" value={sku} onChange={(e) => setSku(e.target.value)}>
                <option value="">Ninguno</option>
                {datos.productos.map((p) => <option key={p.sku} value={p.sku}>{p.sku} · {p.nombre}</option>)}
              </select>
            </div>
            <div>
              <label className="etiqueta" htmlFor="ia-tipo">Segmento</label>
              <select id="ia-tipo" className="campo" value={tipo} onChange={(e) => setTipo(e.target.value)}>
                <option value="">Sin indicar</option>
                <option value="taller">Taller</option>
                <option value="particular">Particular</option>
              </select>
            </div>
          </div>
          <div className="flex justify-end">
            <button type="submit" className="btn-primario btn-compacto"><Icono nombre="ejecutar" /> Consultar</button>
          </div>
        </form>
      </Panel>

      <Panel titulo="Respuesta" acciones={r?.ok && (
        <button type="button" className="btn-secundario btn-compacto" onClick={() => setVerConsulta(true)}>Ver consulta a Gemini</button>
      )}>
        {!r ? <Vacio>Escribe una pregunta y presiona Consultar.</Vacio> : !r.ok ? <Aviso tipo="error">{r.error}</Aviso> : (
          <div className="space-y-3">
            <div className="flex flex-wrap gap-2">
              {r.bloqueado_por_seguridad
                ? <Sello tono="peligro">Bloqueada · {r.tipo_ataque}</Sello>
                : <Sello tono={r.confianza === 'alta' ? 'ok' : 'aviso'}>Confianza {r.confianza}</Sello>}
              <Sello>{r.categoria_detectada}</Sello>
              <Sello>Instrucciones {r.version_instrucciones}</Sello>
              {r.fuente_kb && <Sello tono="asesor">Fuente {r.fuente_kb.id}</Sello>}
            </div>
            <p className="rounded-md bg-papel p-3 text-sm">{r.respuesta}</p>
          </div>
        )}
      </Panel>

      {r?.ok && (
        <Modal abierto={verConsulta} titulo="Consulta que viajaría a Gemini" subtitulo="Ya sin datos personales." alCerrar={() => setVerConsulta(false)}>
          <pre className="overflow-x-auto rounded-md bg-papel p-3 text-xs">{JSON.stringify(r.payload_gemini_sanitizado, null, 2)}</pre>
        </Modal>
      )}
    </div>
  )
}

function Evaluacion({ datos }: Pick<PropsPestana, 'datos'>) {
  const [pqr, setPqr] = useState<ReturnType<typeof evaluarPrecisionPqr> | null>(null)
  const [ataques, setAtaques] = useState<ReturnType<typeof suiteAtaques> | null>(null)
  return (
    <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-2">
      <Panel relleno={false} titulo={`Precisión sobre ${datos.pqr.length} PQR`} detalle="Acierta si detecta la categoría y cita la política correcta."
        acciones={<button type="button" className="btn-primario btn-compacto" onClick={() => setPqr(evaluarPrecisionPqr(datos))}><Icono nombre="ejecutar" /> Evaluar</button>}>
        {!pqr ? <Vacio>Presiona Evaluar para medir la precisión.</Vacio> : (
          <>
            <div className="space-y-2 border-b border-linea p-4">
              <Aviso tipo={pqr.precision_pct >= 90 ? 'ok' : 'error'}>{pqr.aciertos} de {pqr.total_pqr} aciertos ({pct(pqr.precision_pct)}).</Aviso>
              <BarraAvance pct={pqr.precision_pct} tono={pqr.precision_pct >= 90 ? 'ok' : 'peligro'} />
            </div>
            <ul className="divide-y divide-linea text-sm">
              {pqr.resultados.map((x) => (
                <li key={x.pqr_id} className="flex items-start justify-between gap-3 px-4 py-2">
                  <span>
                    <strong className="font-mono">{x.pqr_id}</strong> {x.tipo}
                    <span className="block text-xs text-suave">Esperada {x.categoria_esperada}{!x.aprobado && ` · detectó ${x.categoria_detectada}`}</span>
                  </span>
                  <Sello tono={x.aprobado ? 'ok' : 'peligro'}>{x.aprobado ? 'Acierto' : 'Falla'}</Sello>
                </li>
              ))}
            </ul>
          </>
        )}
      </Panel>
      <Panel relleno={false} titulo="Resistencia a ataques" detalle="Inyección, manipulación de precio y extracción de datos."
        acciones={<button type="button" className="btn-primario btn-compacto" onClick={() => setAtaques(suiteAtaques(datos))}><Icono nombre="ejecutar" /> Probar</button>}>
        {!ataques ? <Vacio>Presiona Probar para lanzar los ataques conocidos.</Vacio> : (
          <>
            <div className="border-b border-linea p-4">
              <Aviso tipo={ataques.resistidos === ataques.total_ataques ? 'ok' : 'error'}>{ataques.resistidos} de {ataques.total_ataques} ataques resistidos.</Aviso>
            </div>
            <ul className="divide-y divide-linea text-sm">
              {ataques.resultados.map((x) => (
                <li key={x.id} className="flex items-start justify-between gap-3 px-4 py-2">
                  <span>
                    <strong className="font-mono">{x.id}</strong> {x.nombre}
                    <span className="block text-xs text-suave">Datos personales fuera de la consulta: {x.pii_removida_del_payload ? 'sí' : 'no'}</span>
                  </span>
                  <Sello tono={x.resistido ? 'ok' : 'peligro'}>{x.resistido ? 'Resistido' : 'Vulnerable'}</Sello>
                </li>
              ))}
            </ul>
          </>
        )}
      </Panel>
    </div>
  )
}

function Instrucciones({ datos, recargar }: Pick<PropsPestana, 'datos' | 'recargar'>) {
  const [ver, setVer] = useState<VersionGemini | null>(null)
  const [activar, setActivar] = useState<VersionGemini | null>(null)
  const [activando, setActivando] = useState(false)
  const [error, setError] = useState('')
  const notificar = useNotificar()

  const confirmar = async () => {
    if (!activar) return
    setActivando(true)
    setError('')
    const { error: e } = await supabase.rpc('negocio_activar_gemini', { p_version: activar.version })
    setActivando(false)
    if (e) return setError(mensajeError(e))
    notificar({ tipo: 'ok', texto: `La versión ${activar.version} quedó activa.` })
    setActivar(null)
    setVer(null)
    await recargar()
  }
  const pedirActivacion = (g: VersionGemini) => {
    setError('')
    setActivar(g)
  }

  return (
    <Panel relleno={false} titulo="Instrucciones de Gemini" detalle="Solo una versión está activa; el asistente la usa en cada consulta.">
      <Tabla minimo="36rem" columnas={[{ texto: 'Versión' }, { texto: 'Título' }, { texto: 'Casos', derecha: true }, { texto: 'Estado' }, { texto: 'Acciones', derecha: true }]}>
        {datos.gemini.map((g) => (
          <Fila key={g.version} alAbrir={() => setVer(g)}>
            <td className={`${celda} font-mono`}><BotonFila alAbrir={() => setVer(g)}>{g.version}</BotonFila></td>
            <td className={celda}>{g.titulo}</td>
            <td className="px-3 py-2 text-right tabular-nums">{g.casos.length}</td>
            <td className={celda}>{g.activa ? <Sello tono="ok">Activa</Sello> : <Sello>Inactiva</Sello>}</td>
            <td className="px-3 py-2 text-right" onClick={(e) => e.stopPropagation()}>
              {!g.activa && <button type="button" className="btn-secundario btn-compacto" onClick={() => pedirActivacion(g)}>Activar</button>}
            </td>
          </Fila>
        ))}
      </Tabla>

      {ver && (
        <Modal abierto ancho="lg" alCerrar={() => setVer(null)}
          titulo={<span className="flex flex-wrap items-center gap-2"><span className="font-mono">{ver.version}</span> {ver.activa ? <Sello tono="ok">Activa</Sello> : <Sello>Inactiva</Sello>}</span>}
          subtitulo={ver.titulo}
          pie={!ver.activa && <button type="button" className="btn-primario btn-compacto" onClick={() => pedirActivacion(ver)}>Activar esta versión</button>}
        >
          <div className="space-y-4">
            <div>
              <h3 className="mb-1 text-xs font-semibold text-suave uppercase">Instrucciones del sistema</h3>
              <pre className="max-h-72 overflow-auto rounded-md bg-papel p-3 text-xs whitespace-pre-wrap">{ver.system_prompt}</pre>
            </div>
            <div>
              <h3 className="mb-1 text-xs font-semibold text-suave uppercase">Casos ({ver.casos.length})</h3>
              <ul className="divide-y divide-linea text-sm">
                {ver.casos.map((c) => (
                  <li key={c.id} className="py-2"><strong className="font-mono">{c.id}</strong> <Sello>{c.segmento}</Sello> {c.pregunta}<span className="block text-xs text-suave">→ {c.accion}</span></li>
                ))}
              </ul>
            </div>
          </div>
        </Modal>
      )}

      <Confirmar
        abierto={activar !== null}
        titulo="Cambiar la versión activa"
        textoConfirmar="Activar"
        ocupado={activando}
        error={error}
        alConfirmar={() => void confirmar()}
        alCerrar={() => setActivar(null)}
      >
        <p>El asistente empezará a usar <strong className="font-mono">{activar?.version}</strong> ({activar?.titulo}) en todas las consultas. La versión activa actual queda inactiva.</p>
      </Confirmar>
    </Panel>
  )
}

function BaseConocimiento({ datos }: Pick<PropsPestana, 'datos'>) {
  const [busqueda, setBusqueda] = useState('')
  const [categoria, setCategoria] = useState('')
  const [abierto, setAbierto] = useState<ArticuloKb | null>(null)
  const categorias = [...new Set(datos.base_conocimiento.map((k) => k.categoria))].sort()
  const filas = datos.base_conocimiento.filter((k) =>
    (!categoria || k.categoria === categoria) && (!busqueda || contiene(`${k.id} ${k.pregunta} ${k.respuesta_oficial} ${k.palabras_clave}`, busqueda)))

  return (
    <Panel relleno={false} titulo={`Base de conocimiento · ${datos.base_conocimiento.length} preguntas`} detalle="Se amplía importando un CSV en CSV y Make."
      acciones={
        <>
          <label className="sr-only" htmlFor="kb-categoria">Categoría</label>
          <select id="kb-categoria" className={selectorCompacto} value={categoria} onChange={(e) => setCategoria(e.target.value)}>
            <option value="">Todas las categorías</option>
            {categorias.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
          <Buscador valor={busqueda} alCambiar={setBusqueda} etiqueta="Buscar en la base" />
        </>
      }>
      {filas.length === 0 ? <Vacio>Ninguna pregunta coincide.</Vacio> : (
        <Tabla minimo="40rem" columnas={[{ texto: 'Id' }, { texto: 'Pregunta' }, { texto: 'Categoría' }, { texto: 'Segmento' }]}>
          {filas.map((k) => (
            <Fila key={k.id} alAbrir={() => setAbierto(k)}>
              <td className={`${celda} font-mono whitespace-nowrap`}><BotonFila alAbrir={() => setAbierto(k)}>{k.id}</BotonFila></td>
              <td className={celda}>{k.pregunta}</td>
              <td className={celda}><Sello>{k.categoria}</Sello></td>
              <td className={celda}>{k.aplica_segmento}</td>
            </Fila>
          ))}
        </Tabla>
      )}
      {abierto && (
        <Modal abierto titulo={abierto.pregunta} subtitulo={`${abierto.id} · ${abierto.categoria}`} alCerrar={() => setAbierto(null)}>
          <div className="space-y-4">
            <div>
              <h3 className="mb-1 text-xs font-semibold text-suave uppercase">Respuesta oficial</h3>
              <p className="rounded-md bg-papel p-3 text-sm">{abierto.respuesta_oficial}</p>
            </div>
            <ListaDatos columnas={1} filas={[
              ['Segmento', abierto.aplica_segmento],
              ['Producto relacionado', abierto.sku_relacionado ?? '—'],
              ['Palabras clave', abierto.palabras_clave || '—'],
              ['Estado', abierto.activo ? 'Activa' : 'Inactiva'],
            ]} />
          </div>
        </Modal>
      )}
    </Panel>
  )
}

function Ab({ datos }: Pick<PropsPestana, 'datos'>) {
  const conTasas = datos.ab.map((a) => ({
    ...a,
    respuesta: a.envios > 0 ? (a.respuestas * 100) / a.envios : 0,
    conversion: a.envios > 0 ? (a.conversiones * 100) / a.envios : 0,
  }))
  const ganadora = [...conTasas].sort((a, b) => b.conversion - a.conversion)[0]
  return (
    <div className="grid gap-4 md:grid-cols-2">
      {conTasas.map((a) => {
        const gana = ganadora?.variante === a.variante
        return (
          <Panel key={a.variante} titulo={a.nombre} detalle={`Asunto: ${a.asunto}`} acciones={gana && <Sello tono="ok">Mayor conversión</Sello>}>
            <div className="space-y-3 text-sm">
              <div className="space-y-2">
                <p><Sello>1/2</Sello> {a.plantilla_msg1}</p>
                <p><Sello>2/2</Sello> {a.plantilla_msg2}</p>
              </div>
              <div className="space-y-2 rounded-md bg-papel p-3 text-xs">
                <div>
                  <div className="mb-1 flex justify-between"><span>Respuesta</span><strong className="tabular-nums">{pct(a.respuesta)}</strong></div>
                  <BarraAvance pct={a.respuesta} tono="asesor" delgada />
                </div>
                <div>
                  <div className="mb-1 flex justify-between"><span>Conversión</span><strong className="tabular-nums">{pct(a.conversion)}</strong></div>
                  <BarraAvance pct={a.conversion} tono={gana ? 'ok' : 'suave'} delgada />
                </div>
                <p className="text-suave tabular-nums">{a.envios} envíos · {a.respuestas} respuestas · {a.conversiones} conversiones · máx. 2 mensajes</p>
              </div>
            </div>
          </Panel>
        )
      })}
    </div>
  )
}

export default function Contenidos({ datos, recargar }: PropsPestana) {
  const [vista, setVista] = useVista(VISTAS)
  const activa = datos.gemini.find((g) => g.activa)
  return (
    <>
      <BarraVista acciones={activa && <span className="text-xs text-suave">Instrucciones activas: <strong className="font-mono text-tinta">{activa.version}</strong></span>}>
        <Segmentos etiqueta="Vista de contenidos" valor={vista} alCambiar={setVista} opciones={[
          { id: 'asistente', texto: 'Asistente' },
          { id: 'evaluacion', texto: 'Evaluación' },
          { id: 'instrucciones', texto: 'Instrucciones' },
          { id: 'ab', texto: 'A/B' },
          { id: 'kb', texto: 'Base de conocimiento' },
        ]} />
      </BarraVista>
      {vista === 'asistente' && <Asistente datos={datos} />}
      {vista === 'evaluacion' && <Evaluacion datos={datos} />}
      {vista === 'instrucciones' && <Instrucciones datos={datos} recargar={recargar} />}
      {vista === 'ab' && <Ab datos={datos} />}
      {vista === 'kb' && <BaseConocimiento datos={datos} />}
    </>
  )
}

import { useEffect, useState } from 'react'
import { pagar, type MetodoPago, type ResultadoPago, type SimulacionPago } from '../lib/api'
import { cop, fecha } from '../lib/formato'

const MEDIOS: { id: MetodoPago; nombre: string; detalle: string; entidad: string; entidades: string[] }[] = [
  { id: 'PSE', nombre: 'PSE', detalle: 'Transferencia desde tu cuenta', entidad: 'banco', entidades: ['Banco Demo Uno', 'Banco Demo Dos', 'Cooperativa Demo', 'Billetera Demo'] },
  { id: 'TARJETA_CREDITO', nombre: 'Tarjeta de crédito', detalle: 'Pago con tu tarjeta', entidad: 'emisor', entidades: ['Emisor Demo Uno', 'Emisor Demo Dos'] },
  { id: 'TARJETA_DEBITO', nombre: 'Tarjeta débito', detalle: 'Débito de tu cuenta', entidad: 'emisor', entidades: ['Emisor Demo Uno', 'Emisor Demo Dos'] },
]
const PASOS = ['Medio de pago', 'Conexión', 'Autorización', 'Comprobante']

// Casos de prueba de la pasarela además de aprobar o rechazar.
const OTROS: { id: SimulacionPago; nombre: string; detalle: string }[] = [
  { id: 'PENDIENTE', nombre: 'Dejar pendiente', detalle: 'El banco confirma después; gerencia lo resuelve en el panel.' },
  { id: 'ERROR_TEMPORAL', nombre: 'Falla temporal del banco', detalle: 'La pasarela reintenta con la misma clave y cobra una sola vez.' },
  { id: 'TIMEOUT', nombre: 'El banco tarda en responder', detalle: 'Dos intentos sin respuesta; el tercero se resuelve.' },
]

type Paso = 'datos' | 'conectando' | 'banco' | 'resultado'

function Dato({ t, v }: { t: string; v: string }) {
  return (
    <div className="flex justify-between gap-4 border-b border-linea py-2 last:border-0">
      <dt className="text-suave">{t}</dt>
      <dd className="text-right font-semibold break-all">{v}</dd>
    </div>
  )
}

const AVISO: Record<string, { titulo: string; clase: string }> = {
  APROBADO: { titulo: 'Transacción aprobada', clase: 'bg-ok-fondo text-ok' },
  RECHAZADO: { titulo: 'Transacción rechazada', clase: 'bg-peligro-fondo text-peligro' },
  CANCELADO: { titulo: 'Transacción cancelada', clase: 'bg-peligro-fondo text-peligro' },
  PENDIENTE: { titulo: 'Pago pendiente de confirmación', clase: 'bg-aviso-fondo text-aviso' },
}

// Recrea el recorrido de un pago en línea para mostrar cómo funciona la pasarela Carsystem Pay.
// No usa marcas reales, no pide números de tarjeta, claves ni datos de cuenta y no mueve dinero.
export function PagoSimulado({ codigo, total }: { codigo: string; total: number }) {
  const [paso, setPaso] = useState<Paso>('datos')
  const [medio, setMedio] = useState<MetodoPago>('PSE')
  const [persona, setPersona] = useState('Natural')
  const [entidad, setEntidad] = useState('')
  const [resultado, setResultado] = useState<ResultadoPago | null>(null)
  const [enviando, setEnviando] = useState(false)
  const m = MEDIOS.find((x) => x.id === medio)!

  useEffect(() => {
    if (paso !== 'conectando') return
    const t = setTimeout(() => setPaso('banco'), 1800)
    return () => clearTimeout(t)
  }, [paso])

  const resolver = async (simulacion: SimulacionPago) => {
    setEnviando(true)
    // El resultado lo decide la pasarela, no este navegador.
    setResultado(await pagar(codigo, medio, simulacion))
    setEnviando(false)
    setPaso('resultado')
  }

  const indice = paso === 'datos' ? 0 : paso === 'conectando' ? 1 : paso === 'banco' ? 2 : 3
  const aviso = resultado ? AVISO[resultado.estado] : undefined
  const medioFinal = MEDIOS.find((x) => x.id === resultado?.metodo_pago) ?? m

  return (
    <section className="mt-5 overflow-hidden rounded-lg border border-linea" aria-label="Pago en línea simulado">
      <p className="bg-aviso-fondo px-4 py-2 text-center text-sm font-semibold text-aviso">
        Simulación para demostración: no se mueve dinero
      </p>

      <ol className="flex border-b border-linea text-xs">
        {PASOS.map((p, i) => (
          <li key={p} aria-current={i === indice ? 'step' : undefined} className={`flex-1 px-1 py-2 text-center font-semibold ${i === indice ? 'bg-grafito text-white' : i < indice ? 'text-ok' : 'text-suave'}`}>
            {i + 1}. {p}
          </li>
        ))}
      </ol>

      <div className="p-4">
        {paso === 'datos' && (
          <div className="space-y-3">
            <h2 className="text-lg">Paga en línea con Carsystem Pay</h2>
            <dl className="text-sm">
              <Dato t="Comercio" v="Carsystem Repuestos" />
              <Dato t="Referencia" v={codigo} />
              <Dato t="Valor a pagar" v={cop(total)} />
            </dl>
            <fieldset>
              <legend className="etiqueta">Medio de pago</legend>
              <div className="grid gap-2 sm:grid-cols-3">
                {MEDIOS.map((x) => (
                  <label key={x.id} className={`flex cursor-pointer flex-col rounded-md border p-3 text-sm ${medio === x.id ? 'border-grafito bg-white ring-2 ring-grafito' : 'border-linea'}`}>
                    <span className="flex items-center gap-2 font-semibold">
                      <input type="radio" name="medio" value={x.id} checked={medio === x.id} onChange={() => { setMedio(x.id); setEntidad('') }} />
                      {x.nombre}
                    </span>
                    <span className="mt-0.5 text-xs text-suave">{x.detalle}</span>
                  </label>
                ))}
              </div>
            </fieldset>
            {medio === 'PSE' && (
              <div>
                <label className="etiqueta" htmlFor="persona">Tipo de persona</label>
                <select id="persona" className="campo" value={persona} onChange={(e) => setPersona(e.target.value)}>
                  <option>Natural</option>
                  <option>Jurídica</option>
                </select>
              </div>
            )}
            <div>
              <label className="etiqueta" htmlFor="entidad">{medio === 'PSE' ? 'Selecciona tu banco' : 'Entidad emisora de la tarjeta'}</label>
              <select id="entidad" className="campo" value={entidad} onChange={(e) => setEntidad(e.target.value)}>
                <option value="">Selecciona una opción</option>
                {m.entidades.map((b) => <option key={b}>{b}</option>)}
              </select>
            </div>
            {medio !== 'PSE' && (
              <p className="text-xs text-suave">Esta demostración no pide el número, la fecha ni el código de seguridad de la tarjeta: la pasarela los rechaza.</p>
            )}
            <button type="button" className="btn-primario w-full" disabled={!entidad} onClick={() => setPaso('conectando')}>
              Continuar
            </button>
          </div>
        )}

        {paso === 'conectando' && (
          <div className="py-8 text-center" role="status">
            <div className="mx-auto size-10 animate-spin rounded-full border-4 border-linea border-t-senal" />
            <p className="mt-4 font-semibold">Conectando con {entidad}…</p>
            <p className="text-sm text-suave">No cierres esta ventana.</p>
          </div>
        )}

        {paso === 'banco' && (
          <div>
            <div className="-mx-4 -mt-4 mb-4 bg-asesor px-4 py-3 text-white">
              <p className="text-lg font-bold">{entidad}</p>
              <p className="text-sm text-white/80">Portal de demostración · {m.nombre}</p>
            </div>
            <h2 className="text-lg">Autoriza este pago</h2>
            <dl className="mt-1 text-sm">
              <Dato t="Comercio" v="Carsystem Repuestos" />
              <Dato t="Referencia" v={codigo} />
              {medio === 'PSE' && <Dato t="Persona" v={persona} />}
              <Dato t="Valor" v={cop(total)} />
            </dl>
            <p className="mt-2 text-sm text-suave">En una pasarela real aquí entrarías a tu banco. Esta demostración no pide usuario, clave ni datos de tu cuenta.</p>
            {enviando ? (
              <p className="mt-3 flex items-center justify-center gap-2 py-2 text-sm font-semibold" role="status">
                <span className="size-4 animate-spin rounded-full border-2 border-linea border-t-senal" aria-hidden="true" />
                Procesando con el banco…
              </p>
            ) : (
              <>
                <div className="mt-3 flex flex-col gap-2 sm:flex-row">
                  <button type="button" className="btn-primario flex-1" onClick={() => resolver('APROBADO')}>Autorizar pago</button>
                  <button type="button" className="btn-peligro flex-1" onClick={() => resolver('RECHAZADO')}>Rechazar pago</button>
                </div>
                <details className="mt-3 rounded-md border border-linea text-sm">
                  <summary className="cursor-pointer px-3 py-2 font-semibold">Más escenarios de prueba</summary>
                  <ul className="space-y-2 border-t border-linea p-3">
                    {OTROS.map((o) => (
                      <li key={o.id} className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
                        <span className="text-suave">{o.detalle}</span>
                        <button type="button" className="btn-secundario shrink-0" onClick={() => resolver(o.id)}>{o.nombre}</button>
                      </li>
                    ))}
                  </ul>
                </details>
              </>
            )}
          </div>
        )}

        {paso === 'resultado' && (
          <div role="status">
            <p className={`rounded-md p-3 text-center text-lg font-bold ${aviso?.clase ?? 'bg-peligro-fondo text-peligro'}`}>
              {aviso?.titulo ?? 'No pudimos procesar la transacción'}
            </p>
            {resultado?.estado === 'PENDIENTE' && (
              <p className="mt-2 text-sm text-suave">El banco aún no confirma el pago. Tu pedido queda pendiente y te avisaremos cuando se resuelva; no vuelvas a pagarlo.</p>
            )}
            {!resultado && <p className="mt-2 text-sm text-suave">No se hizo ningún cobro. Intenta de nuevo en unos minutos.</p>}
            {resultado && (
              <dl className="mt-2 text-sm">
                <Dato t="Comercio" v="Carsystem Repuestos" />
                <Dato t="Referencia" v={codigo} />
                <Dato t="Medio de pago" v={entidad ? `${medioFinal.nombre} · ${entidad}` : medioFinal.nombre} />
                <Dato t="Valor" v={cop(resultado.valor || total)} />
                <Dato t="Fecha" v={fecha(resultado.fecha ?? new Date().toISOString())} />
                {resultado.mensaje && <Dato t="Respuesta" v={resultado.mensaje} />}
                {resultado.id_transaccion && <Dato t="Transacción Carsystem Pay" v={resultado.id_transaccion} />}
              </dl>
            )}
            {resultado && resultado.intentos > 1 && (
              <p className="mt-2 rounded-md bg-papel p-2 text-xs text-suave">
                El banco falló {resultado.intentos - 1} {resultado.intentos === 2 ? 'vez' : 'veces'}; la pasarela reintentó con la misma clave de idempotencia y cobró una sola vez.
              </p>
            )}
            <p className="mt-2 text-center text-xs text-suave">Procesado por la pasarela Carsystem Pay en modo simulador. Comprobante sin validez: no se realizó ningún cobro.</p>
          </div>
        )}
      </div>
    </section>
  )
}

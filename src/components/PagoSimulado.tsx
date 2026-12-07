import { useEffect, useState } from 'react'
import { pagar } from '../lib/api'
import { cop, fecha } from '../lib/formato'

const BANCOS = ['Banco Demo Uno', 'Banco Demo Dos', 'Cooperativa Demo', 'Billetera Demo']
const PASOS = ['Tus datos', 'Conexión', 'Banco', 'Comprobante']

type Paso = 'datos' | 'conectando' | 'banco' | 'resultado'
type Resultado = 'aprobado' | 'rechazado' | 'error'

function Dato({ t, v }: { t: string; v: string }) {
  return (
    <div className="flex justify-between gap-4 border-b border-linea py-2 last:border-0">
      <dt className="text-suave">{t}</dt>
      <dd className="text-right font-semibold break-all">{v}</dd>
    </div>
  )
}

// Recrea el recorrido de un pago por transferencia para mostrar cómo funciona.
// No usa marcas reales, no pide claves ni datos de cuenta y no mueve dinero.
export function PagoSimulado({ codigo, total }: { codigo: string; total: number }) {
  const [paso, setPaso] = useState<Paso>('datos')
  const [persona, setPersona] = useState('Natural')
  const [banco, setBanco] = useState('')
  const [resultado, setResultado] = useState<Resultado | null>(null)
  const [hora, setHora] = useState('')
  const [transaccion, setTransaccion] = useState('')
  const [enviando, setEnviando] = useState(false)

  useEffect(() => {
    if (paso !== 'conectando') return
    const t = setTimeout(() => setPaso('banco'), 1800)
    return () => clearTimeout(t)
  }, [paso])

  const resolver = async (aprobar: boolean) => {
    setEnviando(true)
    // El resultado lo decide la pasarela, no este navegador.
    const r = await pagar(codigo, aprobar)
    setEnviando(false)
    setHora(r?.fecha ?? new Date().toISOString())
    setTransaccion(r?.id_transaccion ?? '')
    setResultado(r?.estado === 'APROBADO' ? 'aprobado' : r?.estado === 'RECHAZADO' || r?.estado === 'CANCELADO' ? 'rechazado' : 'error')
    setPaso('resultado')
  }

  const indice = paso === 'datos' ? 0 : paso === 'conectando' ? 1 : paso === 'banco' ? 2 : 3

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
            <h2 className="text-lg">Paga con transferencia bancaria</h2>
            <dl className="text-sm">
              <Dato t="Comercio" v="Carsystem Repuestos" />
              <Dato t="Referencia" v={codigo} />
              <Dato t="Valor a pagar" v={cop(total)} />
            </dl>
            <div>
              <label className="etiqueta" htmlFor="persona">Tipo de persona</label>
              <select id="persona" className="campo" value={persona} onChange={(e) => setPersona(e.target.value)}>
                <option>Natural</option>
                <option>Jurídica</option>
              </select>
            </div>
            <div>
              <label className="etiqueta" htmlFor="banco">Selecciona tu banco</label>
              <select id="banco" className="campo" value={banco} onChange={(e) => setBanco(e.target.value)}>
                <option value="">A continuación seleccione su banco</option>
                {BANCOS.map((b) => <option key={b}>{b}</option>)}
              </select>
            </div>
            <button type="button" className="btn-primario w-full" disabled={!banco} onClick={() => setPaso('conectando')}>
              Continuar al banco
            </button>
          </div>
        )}

        {paso === 'conectando' && (
          <div className="py-8 text-center" role="status">
            <div className="mx-auto size-10 animate-spin rounded-full border-4 border-linea border-t-senal" />
            <p className="mt-4 font-semibold">Conectando con {banco}…</p>
            <p className="text-sm text-suave">No cierres esta ventana.</p>
          </div>
        )}

        {paso === 'banco' && (
          <div>
            <div className="-mx-4 -mt-4 mb-4 bg-asesor px-4 py-3 text-white">
              <p className="text-lg font-bold">{banco}</p>
              <p className="text-sm text-white/80">Portal de demostración</p>
            </div>
            <h2 className="text-lg">Autoriza este pago</h2>
            <dl className="mt-1 text-sm">
              <Dato t="Comercio" v="Carsystem Repuestos" />
              <Dato t="Referencia" v={codigo} />
              <Dato t="Persona" v={persona} />
              <Dato t="Valor" v={cop(total)} />
            </dl>
            <p className="mt-2 text-sm text-suave">En una pasarela real aquí entrarías a tu banco. Esta demostración no pide usuario, clave ni datos de tu cuenta.</p>
            <div className="mt-3 flex flex-col gap-2 sm:flex-row">
              <button type="button" className="btn-primario flex-1" disabled={enviando} onClick={() => resolver(true)}>Autorizar pago</button>
              <button type="button" className="btn-peligro flex-1" disabled={enviando} onClick={() => resolver(false)}>Rechazar pago</button>
            </div>
          </div>
        )}

        {paso === 'resultado' && (
          <div role="status">
            <p className={`rounded-md p-3 text-center text-lg font-bold ${resultado === 'aprobado' ? 'bg-ok-fondo text-ok' : 'bg-peligro-fondo text-peligro'}`}>
              {resultado === 'aprobado' ? 'Transacción aprobada' : resultado === 'rechazado' ? 'Transacción rechazada' : 'No pudimos procesar la transacción'}
            </p>
            {resultado !== 'error' && (
              <dl className="mt-2 text-sm">
                <Dato t="Comercio" v="Carsystem Repuestos" />
                <Dato t="Referencia" v={codigo} />
                <Dato t="Banco" v={banco} />
                <Dato t="Valor" v={cop(total)} />
                <Dato t="Fecha" v={fecha(hora)} />
                {transaccion && <Dato t="Transacción Carsystem Pay" v={transaccion} />}
              </dl>
            )}
            <p className="mt-2 text-center text-xs text-suave">Procesado por la pasarela Carsystem Pay en modo simulador. Comprobante sin validez: no se realizó ningún cobro.</p>
          </div>
        )}
      </div>
    </section>
  )
}

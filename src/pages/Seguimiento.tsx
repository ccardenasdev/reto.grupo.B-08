import { useState, type FormEvent } from 'react'
import { useSearchParams } from 'react-router-dom'
import { consultarSeguimiento, ERROR_SEGUIMIENTO, type ResultadoSeguimiento } from '../lib/api'
import { ESTADOS, fecha } from '../lib/formato'

export function ResultadoPedido({ r }: { r: ResultadoSeguimiento }) {
  return (
    <section className="tarjeta mt-4 p-4" aria-live="polite">
      <p className="text-sm text-suave">Estado actual</p>
      <p className="text-2xl font-bold">{ESTADOS[r.estado] ?? r.estado}</p>
      <p className="mt-1 text-sm text-suave">Recibida: {fecha(r.recibida_at)}</p>
      <ul className="mt-3 divide-y divide-linea">
        {r.items.map((i, n) => (
          <li key={n} className="flex justify-between py-2">
            <span>{i.producto}</span>
            <span className="font-semibold">× {i.cantidad}</span>
          </li>
        ))}
      </ul>
    </section>
  )
}

export default function Seguimiento() {
  const [params] = useSearchParams()
  // Desde "Mis pedidos" llega el código; el teléfono se sigue pidiendo para mostrar el estado.
  const [codigo, setCodigo] = useState(() => (params.get('codigo') ?? '').slice(0, 32))
  const [ultimos4, setUltimos4] = useState('')
  const [resultado, setResultado] = useState<ResultadoSeguimiento | null>(null)
  const [error, setError] = useState(false)
  const [cargando, setCargando] = useState(false)

  const enviar = async (e: FormEvent) => {
    e.preventDefault()
    setCargando(true)
    setError(false)
    setResultado(null)
    const r = await consultarSeguimiento(codigo.trim(), ultimos4.trim())
    setCargando(false)
    if (r) setResultado(r)
    else setError(true)
  }

  return (
    <div className="contenedor max-w-xl">
      <h1 className="text-2xl">Seguimiento de tu pedido</h1>
      <form className="tarjeta mt-4 space-y-4 p-4" onSubmit={enviar}>
        <div>
          <label className="etiqueta" htmlFor="codigo">Código de seguimiento</label>
          <input id="codigo" className="campo font-mono uppercase" autoComplete="off" required maxLength={32} value={codigo} onChange={(e) => setCodigo(e.target.value)} />
        </div>
        <div>
          <label className="etiqueta" htmlFor="ultimos4">Últimos 4 dígitos de tu teléfono</label>
          <input id="ultimos4" className="campo" inputMode="numeric" autoComplete="off" required maxLength={4} value={ultimos4} onChange={(e) => setUltimos4(e.target.value)} />
        </div>
        <button type="submit" className="btn-primario w-full" disabled={cargando}>
          {cargando ? 'Consultando…' : 'Consultar'}
        </button>
      </form>
      {error && <p role="alert" className="mt-4 rounded-md bg-peligro-fondo p-3 text-peligro">{ERROR_SEGUIMIENTO}</p>}
      {resultado && <ResultadoPedido r={resultado} />}
    </div>
  )
}

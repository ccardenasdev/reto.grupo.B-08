import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { cop, fecha, mensajeError } from '../../lib/formato'
import { supabase } from '../../lib/supabase'

type Pendiente = { id: string; solicitud_id: string; codigo: string; porcentaje: number; motivo: string; solicitado_at: string; subtotal_cop: number }

export default function Descuentos() {
  const [filas, setFilas] = useState<Pendiente[]>([])
  const [error, setError] = useState('')

  const cargar = useCallback(async () => {
    const { data, error: e } = await supabase.rpc('descuentos_pendientes')
    if (e) setError(mensajeError(e))
    else setFilas((data ?? []) as Pendiente[])
  }, [])

  useEffect(() => {
    cargar()
  }, [cargar])

  const resolver = async (id: string, aprobar: boolean) => {
    setError('')
    const { error: e } = await supabase.rpc('descuento_resolver', { p_descuento: id, p_aprobar: aprobar })
    if (e) setError(mensajeError(e))
    cargar()
  }

  return (
    <>
      <h1 className="text-2xl">Descuentos por aprobar</h1>
      {error && <p role="alert" className="mt-3 rounded-md bg-peligro-fondo p-3 text-peligro">{error}</p>}
      {filas.length === 0 && !error && <p className="mt-3">No hay descuentos pendientes.</p>}
      <ul className="mt-3 space-y-3">
        {filas.map((d) => (
          <li key={d.id} className="tarjeta flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <p className="text-lg font-bold">{d.porcentaje} % sobre {cop(d.subtotal_cop)}</p>
              <p className="break-words">{d.motivo}</p>
              <p className="text-sm text-suave">
                <Link className="font-mono underline" to={`/panel/solicitud/${d.solicitud_id}`}>{d.codigo}</Link> · {fecha(d.solicitado_at)}
              </p>
            </div>
            <div className="flex gap-2">
              <button className="btn-primario" onClick={() => resolver(d.id, true)}>Aprobar</button>
              <button className="btn-peligro" onClick={() => resolver(d.id, false)}>Rechazar</button>
            </div>
          </li>
        ))}
      </ul>
    </>
  )
}

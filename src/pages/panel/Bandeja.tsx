import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { CANALES, ESTADOS, cop, horasTexto, mensajeError } from '../../lib/formato'
import { supabase } from '../../lib/supabase'
import type { Rol } from './sesion'

export type FilaBandeja = {
  id: string
  codigo: string
  estado: string
  canal: string
  tipo_cliente: string
  vehiculo: string
  asesor_id: string | null
  asignada_a_mi: boolean | null
  asesor_nombre: string | null
  nombre: string
  telefono: string
  horas: number
  alerta_4h: boolean
  total_cop: number
}

export function FilaSolicitud({ s, puedeTomar, alTomar }: { s: FilaBandeja; puedeTomar: boolean; alTomar: () => void }) {
  return (
    <li className={`tarjeta flex flex-col gap-3 p-4 md:flex-row md:items-center md:justify-between ${s.alerta_4h ? 'border-l-4 border-l-peligro' : ''}`}>
      <div className="min-w-0">
        <p className="flex flex-wrap items-center gap-2">
          <span className="sello bg-papel">{ESTADOS[s.estado]}</span>
          <span className="sello bg-papel">{CANALES[s.canal]}</span>
          {s.alerta_4h && <span className="sello bg-peligro-fondo text-peligro">Más de 4 h sin precio</span>}
        </p>
        <p className="mt-1 font-semibold break-words">{s.nombre}</p>
        <p className="text-sm break-words text-suave">
          {s.telefono} · {s.tipo_cliente} · {s.vehiculo}
        </p>
        <p className="text-sm text-suave">
          <span className="font-mono">{s.codigo}</span> · {cop(s.total_cop)} · {s.asesor_nombre ?? 'Sin asignar'}
        </p>
      </div>
      <div className="flex items-center gap-3">
        <p className="text-right">
          <span className={`block text-lg font-bold ${s.alerta_4h ? 'text-peligro' : ''}`}>{horasTexto(s.horas)}</span>
          <span className="text-xs text-suave">transcurrido</span>
        </p>
        {puedeTomar && !s.asesor_id && (
          <button className="btn-secundario" onClick={alTomar}>Tomar</button>
        )}
        {(!puedeTomar || s.asesor_id) && (
          <Link className="btn-primario" to={`/panel/solicitud/${s.id}`}>Abrir</Link>
        )}
      </div>
    </li>
  )
}

export default function Bandeja({ rol }: { rol: Rol }) {
  const [filas, setFilas] = useState<FilaBandeja[]>([])
  const [error, setError] = useState('')
  const [cargando, setCargando] = useState(true)

  const cargar = useCallback(async () => {
    const { data, error: e } = await supabase.rpc('panel_bandeja')
    if (e) setError(mensajeError(e))
    else setFilas((data ?? []) as FilaBandeja[])
    setCargando(false)
  }, [])

  useEffect(() => {
    cargar()
    const t = setInterval(cargar, 60_000)
    return () => clearInterval(t)
  }, [cargar])

  const tomar = async (id: string) => {
    const { error: e } = await supabase.rpc('panel_tomar', { p_id: id })
    if (e) setError(mensajeError(e))
    cargar()
  }

  const alertas = filas.filter((f) => f.alerta_4h).length

  return (
    <>
      <h1 className="text-2xl">Bandeja de solicitudes</h1>
      <p className="text-sm text-suave">
        {filas.length} visibles · <span className={alertas ? 'font-semibold text-peligro' : ''}>{alertas} con más de 4 h sin precio</span>
      </p>
      {error && <p role="alert" className="mt-3 rounded-md bg-peligro-fondo p-3 text-peligro">{error}</p>}
      {cargando && <p className="mt-3">Cargando…</p>}
      {!cargando && !error && filas.length === 0 && <p className="mt-3">No hay solicitudes.</p>}
      <ul className="mt-3 space-y-3">
        {filas.map((s) => (
          <FilaSolicitud key={s.id} s={s} puedeTomar={rol === 'asesor'} alTomar={() => tomar(s.id)} />
        ))}
      </ul>
    </>
  )
}

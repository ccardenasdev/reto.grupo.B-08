import { useCallback, useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { mensajeError } from '../../../lib/formato'
import type { DatosNegocio, DatosTablero } from '../../../lib/negocio/tipos'
import { supabase } from '../../../lib/supabase'
import { Icono, ProveedorNotificaciones } from './comun'
import Configuracion from './Configuracion'
import Contenidos from './Contenidos'
import Ecommerce from './Ecommerce'
import Integraciones from './Integraciones'
import Marketing from './Marketing'
import Pagos from './Pagos'
import Rfm from './Rfm'
import Tablero from './Tablero'

export type PropsPestana = {
  datos: DatosNegocio
  /** Cartera RFM y solicitudes resumidas; null si no se pudieron cargar (ver errorTablero). */
  tablero: DatosTablero | null
  errorTablero: string
  recargar: () => Promise<void>
}

const PESTANAS = [
  { id: 'indicadores', nombre: 'Indicadores', Vista: Tablero },
  { id: 'marketing', nombre: 'Marketing', Vista: Marketing },
  { id: 'ecommerce', nombre: 'E-Commerce', Vista: Ecommerce },
  { id: 'pagos', nombre: 'Pagos', Vista: Pagos },
  { id: 'contenidos', nombre: 'Contenidos e IA', Vista: Contenidos },
  { id: 'rfm', nombre: 'Cartera RFM', Vista: Rfm },
  { id: 'integraciones', nombre: 'CSV y Make', Vista: Integraciones },
] as const

const hora = (d: Date) => d.toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit' })

/** Frente de negocio (Componente 8). Solo gerencia y el dueño llegan aquí; la base lo vuelve a comprobar. */
export default function Negocio() {
  const [datos, setDatos] = useState<DatosNegocio | null>(null)
  const [tablero, setTablero] = useState<DatosTablero | null>(null)
  const [error, setError] = useState('')
  const [errorTablero, setErrorTablero] = useState('')
  const [actualizado, setActualizado] = useState<Date | null>(null)
  const [cargando, setCargando] = useState(false)
  const [configAbierta, setConfigAbierta] = useState(false)
  const [parametros, setParametros] = useSearchParams()
  const activa = PESTANAS.find((p) => p.id === parametros.get('pestana')) ?? PESTANAS[0]

  // Dos lecturas independientes: si falla la del tablero, las demás pestañas siguen funcionando.
  const recargar = useCallback(async () => {
    setCargando(true)
    const [d, t] = await Promise.all([supabase.rpc('negocio_datos'), supabase.rpc('negocio_tablero')])
    if (d.error) setError(mensajeError(d.error))
    else {
      setError('')
      setDatos(d.data as DatosNegocio)
    }
    if (t.error) setErrorTablero(mensajeError(t.error))
    else {
      setErrorTablero('')
      setTablero(t.data as DatosTablero)
    }
    setActualizado(new Date())
    setCargando(false)
  }, [])

  useEffect(() => {
    void recargar()
  }, [recargar])

  // En el celular las pestañas se desplazan de lado: la activa siempre queda a la vista.
  useEffect(() => {
    document.getElementById(`pestana-${activa.id}`)?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' })
  }, [activa.id, datos !== null])

  if (error && !datos) return <p role="alert" className="rounded-md bg-peligro-fondo p-3 text-peligro">{error}</p>
  if (!datos) return <p className="text-sm text-suave">Cargando…</p>

  const { Vista } = activa
  const pendientes = datos.sla_pendientes

  return (
    <ProveedorNotificaciones>
      <div className="lg:grid lg:grid-cols-[11.5rem_minmax(0,1fr)] lg:gap-6">
        <div className="mb-4 flex items-center gap-2 border-b border-linea pb-2 lg:sticky lg:top-4 lg:mb-0 lg:flex-col lg:items-stretch lg:self-start lg:border-0 lg:pb-0">
          <div role="tablist" aria-label="Secciones de negocio" aria-orientation="vertical" className="flex min-w-0 flex-1 gap-1 overflow-x-auto lg:flex-none lg:flex-col">
            {PESTANAS.map((p) => {
              const seleccionada = activa.id === p.id
              return (
                <button
                  key={p.id}
                  id={`pestana-${p.id}`}
                  type="button"
                  role="tab"
                  aria-selected={seleccionada}
                  aria-controls="panel-negocio"
                  onClick={() => setParametros({ pestana: p.id }, { replace: true })}
                  className={`flex min-h-9 shrink-0 items-center justify-between gap-2 rounded-md px-3 text-left text-sm font-semibold whitespace-nowrap transition-colors ${seleccionada ? 'bg-grafito text-white' : 'text-suave hover:bg-white hover:text-tinta'}`}
                >
                  {p.nombre}
                  {p.id === 'integraciones' && pendientes > 0 && (
                    <span className={`rounded-full px-1.5 text-xs tabular-nums ${seleccionada ? 'bg-white/20' : 'bg-aviso-fondo text-aviso'}`} aria-label={`${pendientes} solicitudes esperan precio`}>{pendientes}</span>
                  )}
                </button>
              )
            })}
          </div>

          <div className="flex shrink-0 items-center gap-2 lg:mt-4 lg:flex-col lg:items-stretch lg:border-t lg:border-linea lg:pt-4">
            <button type="button" className="btn-icono lg:w-full lg:justify-start lg:gap-2 lg:px-3 lg:text-sm lg:font-semibold" onClick={() => void recargar()} disabled={cargando} aria-label="Actualizar datos" title="Actualizar datos">
              <Icono nombre="actualizar" className={`size-4 ${cargando ? 'animate-spin' : ''}`} />
              <span className="hidden lg:inline">{cargando ? 'Actualizando…' : 'Actualizar'}</span>
            </button>
            <button type="button" className="btn-icono lg:w-full lg:justify-start lg:gap-2 lg:px-3 lg:text-sm lg:font-semibold" onClick={() => setConfigAbierta(true)} aria-label="Configuración del negocio" title="Configuración del negocio">
              <Icono nombre="ajustes" />
              <span className="hidden lg:inline">Configuración</span>
            </button>
            {actualizado && <p className="hidden text-xs text-suave lg:block">Datos de las {hora(actualizado)}</p>}
          </div>
        </div>

        <div id="panel-negocio" role="tabpanel" aria-labelledby={`pestana-${activa.id}`} className="min-w-0 space-y-4">
          {error && <p role="alert" className="rounded-md bg-peligro-fondo p-3 text-sm text-peligro">{error}</p>}
          <Vista datos={datos} tablero={tablero} errorTablero={errorTablero} recargar={recargar} />
        </div>
      </div>

      <Configuracion abierto={configAbierta} alCerrar={() => setConfigAbierta(false)} datos={datos} recargar={recargar} />
    </ProveedorNotificaciones>
  )
}

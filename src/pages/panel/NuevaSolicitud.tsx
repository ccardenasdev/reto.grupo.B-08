import { useState, type FormEvent } from 'react'
import { LIMITES, VERSION_AVISO, validarSolicitud } from '../../../supabase/functions/_shared/validacion'
import { useCatalogo } from '../../lib/catalogo'
import { CANALES, cop, mensajeError } from '../../lib/formato'
import { supabase } from '../../lib/supabase'

const CANALES_MANUALES = ['whatsapp', 'telefono', 'mostrador', 'instagram', 'correo']

export default function NuevaSolicitud() {
  const { productos } = useCatalogo()
  const [canal, setCanal] = useState('whatsapp')
  const [nombre, setNombre] = useState('')
  const [telefono, setTelefono] = useState('')
  const [vehiculo, setVehiculo] = useState('')
  const [tipo, setTipo] = useState('')
  const [cantidades, setCantidades] = useState<Record<string, string>>({})
  const [autoriza, setAutoriza] = useState(false)
  const [errores, setErrores] = useState<Record<string, string>>({})
  const [error, setError] = useState('')
  const [hecho, setHecho] = useState<{ codigo: string; total_cop: number } | null>(null)

  const enviar = async (e: FormEvent) => {
    e.preventDefault()
    setError('')
    const items = Object.entries(cantidades)
      .filter(([, c]) => c !== '' && Number(c) !== 0)
      .map(([sku, c]) => ({ sku, cantidad: Number(c) }))
    const v = validarSolicitud({
      nombre, telefono, vehiculo, tipo_cliente: tipo,
      autoriza_datos: autoriza, autoriza_marketing: false, version_aviso: VERSION_AVISO, campana: null, items,
    }, false)
    if (!v.ok) {
      setErrores(v.errores)
      return
    }
    setErrores({})
    const { data, error: er } = await supabase.rpc('panel_registrar_solicitud', { p: v.datos, p_canal: canal })
    if (er) setError(mensajeError(er))
    else setHecho(data as { codigo: string; total_cop: number })
  }

  if (hecho) {
    return (
      <div className="tarjeta max-w-md p-6">
        <h1 className="text-xl">Solicitud registrada</h1>
        <p className="mt-2 font-mono text-lg font-bold">{hecho.codigo}</p>
        <p>Valor de referencia: {cop(hecho.total_cop)}</p>
        <button className="btn-secundario mt-3" onClick={() => location.assign('/panel')}>Ir a la bandeja</button>
      </div>
    )
  }

  return (
    <form className="max-w-2xl space-y-4" onSubmit={enviar} noValidate>
      <h1 className="text-2xl">Registrar solicitud de otro canal</h1>
      <div className="tarjeta grid gap-3 p-4 sm:grid-cols-2">
        <div>
          <label className="etiqueta" htmlFor="canal">Canal</label>
          <select id="canal" className="campo" value={canal} onChange={(e) => setCanal(e.target.value)}>
            {CANALES_MANUALES.map((c) => <option key={c} value={c}>{CANALES[c]}</option>)}
          </select>
        </div>
        <div>
          <label className="etiqueta" htmlFor="tipoc">Tipo de cliente</label>
          <select id="tipoc" className="campo" value={tipo} onChange={(e) => setTipo(e.target.value)}>
            <option value="">Selecciona…</option>
            <option value="taller">Taller</option>
            <option value="particular">Particular</option>
          </select>
          {errores.tipo_cliente && <p className="error-campo">{errores.tipo_cliente}</p>}
        </div>
        <div>
          <label className="etiqueta" htmlFor="nom">Nombre</label>
          <input id="nom" className="campo" maxLength={LIMITES.nombreMax} value={nombre} onChange={(e) => setNombre(e.target.value)} />
          {errores.nombre && <p className="error-campo">{errores.nombre}</p>}
        </div>
        <div>
          <label className="etiqueta" htmlFor="tel">Teléfono</label>
          <input id="tel" className="campo" type="tel" maxLength={LIMITES.telefonoMaxEntrada} value={telefono} onChange={(e) => setTelefono(e.target.value)} />
          {errores.telefono && <p className="error-campo">{errores.telefono}</p>}
        </div>
        <div className="sm:col-span-2">
          <label className="etiqueta" htmlFor="veh">Vehículo</label>
          <input id="veh" className="campo" maxLength={LIMITES.vehiculoMax} value={vehiculo} onChange={(e) => setVehiculo(e.target.value)} />
          {errores.vehiculo && <p className="error-campo">{errores.vehiculo}</p>}
        </div>
      </div>

      <div className="tarjeta p-4">
        <h2 className="text-lg">Productos</h2>
        <ul className="mt-2 divide-y divide-linea">
          {productos.map((p) => (
            <li key={p.sku} className="flex items-center justify-between gap-3 py-2">
              <label htmlFor={`c-${p.sku}`}>{p.nombre} <span className="text-sm text-suave">{p.sku}</span></label>
              <input
                id={`c-${p.sku}`} className="campo w-20!" type="number" min="0" max={LIMITES.cantidadMax}
                value={cantidades[p.sku] ?? ''} onChange={(e) => setCantidades({ ...cantidades, [p.sku]: e.target.value })}
              />
            </li>
          ))}
        </ul>
        {errores.items && <p className="error-campo">{errores.items}</p>}
      </div>

      <label className="tarjeta flex gap-3 p-4">
        <input type="checkbox" className="mt-1 size-5 shrink-0 accent-senal" checked={autoriza} onChange={(e) => setAutoriza(e.target.checked)} />
        <span>El cliente autorizó por este canal el tratamiento de sus datos (Ley 1581 de 2012, aviso {VERSION_AVISO}).</span>
      </label>
      {errores.autoriza_datos && <p className="error-campo">{errores.autoriza_datos}</p>}
      {error && <p role="alert" className="rounded-md bg-peligro-fondo p-3 text-peligro">{error}</p>}
      <button className="btn-primario w-full">Registrar</button>
    </form>
  )
}

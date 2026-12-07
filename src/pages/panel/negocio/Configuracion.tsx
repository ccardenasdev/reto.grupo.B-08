import { useState, type ChangeEvent, type FormEvent } from 'react'
import { fecha, mensajeError } from '../../../lib/formato'
import type { ConfigNegocio, DatosNegocio } from '../../../lib/negocio/tipos'
import { supabase } from '../../../lib/supabase'
import { Aviso, Modal, useNotificar } from './comun'

type Props = { abierto: boolean; alCerrar: () => void; datos: DatosNegocio; recargar: () => Promise<void> }

/** Umbrales que usan todas las pestañas. Cada cambio queda en la auditoría. */
export default function Configuracion(props: Props) {
  // El formulario se monta al abrir: siempre arranca con la configuración vigente.
  return props.abierto ? <Formulario {...props} /> : null
}

function Formulario({ alCerrar, datos, recargar }: Props) {
  const [c, setC] = useState<ConfigNegocio>(datos.config)
  const [guardando, setGuardando] = useState(false)
  const [error, setError] = useState('')
  const notificar = useNotificar()

  const guardar = async (e: FormEvent) => {
    e.preventDefault()
    setGuardando(true)
    setError('')
    const { error: fallo } = await supabase.rpc('negocio_guardar_config', {
      p: {
        costo_max_por_venta_cop: c.costo_max_por_venta_cop,
        roas_umbral_minimo: c.roas_umbral_minimo,
        margen_minimo_pct: c.margen_minimo_pct,
        plazo_seguimiento_minutos: c.plazo_seguimiento_minutos,
        modo_jurado_2min: c.modo_jurado_2min,
      },
    })
    setGuardando(false)
    if (fallo) return setError(mensajeError(fallo))
    notificar({ tipo: 'ok', texto: 'Configuración guardada.' })
    alCerrar()
    await recargar()
  }

  const numero = (k: keyof ConfigNegocio) => (e: ChangeEvent<HTMLInputElement>) => setC({ ...c, [k]: Number(e.target.value) })

  return (
    <Modal
      abierto
      titulo="Configuración del negocio"
      subtitulo={`Última actualización: ${fecha(datos.config.actualizado_at)}`}
      alCerrar={() => !guardando && alCerrar()}
      pie={
        <>
          <button type="button" className="btn-secundario btn-compacto" onClick={alCerrar} disabled={guardando}>Cancelar</button>
          <button type="submit" form="form-config" className="btn-primario btn-compacto" disabled={guardando}>{guardando ? 'Guardando…' : 'Guardar'}</button>
        </>
      }
    >
      <form id="form-config" onSubmit={guardar} className="space-y-4">
        <fieldset className="grid gap-3 sm:grid-cols-2">
          <legend className="mb-2 text-xs font-semibold text-suave uppercase">Pauta</legend>
          <div>
            <label className="etiqueta" htmlFor="cf-costo">Costo máximo por venta (COP)</label>
            <input id="cf-costo" data-autofocus type="number" min={0} step={1000} required className="campo" value={c.costo_max_por_venta_cop} onChange={numero('costo_max_por_venta_cop')} />
          </div>
          <div>
            <label className="etiqueta" htmlFor="cf-roas">Umbral de ROAS</label>
            <input id="cf-roas" type="number" min={0} max={100} step={0.1} required className="campo" value={c.roas_umbral_minimo} onChange={numero('roas_umbral_minimo')} />
          </div>
        </fieldset>
        <fieldset className="grid gap-3 sm:grid-cols-2">
          <legend className="mb-2 text-xs font-semibold text-suave uppercase">Precios y seguimiento</legend>
          <div>
            <label className="etiqueta" htmlFor="cf-margen">Margen mínimo (%)</label>
            <input id="cf-margen" type="number" min={0} max={79} step={0.5} required className="campo" value={c.margen_minimo_pct} onChange={numero('margen_minimo_pct')} />
          </div>
          <div>
            <label className="etiqueta" htmlFor="cf-plazo">Plazo de seguimiento (min)</label>
            <input id="cf-plazo" type="number" min={1} max={10080} required className="campo" value={c.plazo_seguimiento_minutos} onChange={numero('plazo_seguimiento_minutos')} />
          </div>
        </fieldset>
        <label className="flex items-start gap-2 rounded-md border border-linea p-3 text-sm">
          <input type="checkbox" className="mt-0.5" checked={c.modo_jurado_2min} onChange={(e) => setC({ ...c, modo_jurado_2min: e.target.checked })} />
          <span><strong>Modo jurado</strong><br /><span className="text-suave">El plazo de seguimiento baja a 2 minutos para la demostración.</span></span>
        </label>
        {error && <Aviso tipo="error">{error}</Aviso>}
      </form>
    </Modal>
  )
}

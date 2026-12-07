import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Link, useParams } from 'react-router-dom'
import { CANALES, ESTADOS, cop, fecha, mensajeError } from '../../lib/formato'
import { supabase } from '../../lib/supabase'
import { enlaceCliente } from '../../lib/whatsapp'
import type { Rol } from './sesion'

type DetalleSolicitud = {
  id: string; codigo: string; estado: string; canal: string; tipo_cliente: string; vehiculo: string
  campana_origen: string | null; asesor_id: string | null; asignada_a_mi: boolean | null
  recibida_at: string; primera_respuesta_at: string | null; precio_enviado_at: string | null
  motivo_perdida: string | null; subtotal_cop: number; descuento_cop: number; total_cop: number
  nombre: string; telefono: string
  items: { id: string; sku: string; producto: string; cantidad: number; precio_unitario_cop: number; disponible: boolean | null }[]
  descuentos: { id: string; porcentaje: number; motivo: string; estado: string; solicitado_at: string }[]
}

const SIGUIENTE: Record<string, string | undefined> = {
  recibida: 'en_revision',
  en_revision: 'precio_enviado',
  precio_enviado: 'aprobada',
}
const PUEDE_PERDERSE = ['recibida', 'en_revision', 'precio_enviado', 'aprobada']
const MOTIVOS = ['Precio', 'Compró a competidor', 'Respuesta tardía', 'Sin disponibilidad', 'Sin seguimiento', 'Otro']

type DatosWhatsapp = {
  telefono: string
  items: { sku: string; producto: string; cantidad: number; alcanza: boolean }[]
}

export default function Detalle({ rol }: { rol: Rol }) {
  const { id = '' } = useParams()
  const [s, setS] = useState<DetalleSolicitud | null>(null)
  const [error, setError] = useState('')
  const [motivo, setMotivo] = useState('')
  const [pct, setPct] = useState('')
  const [motivoDesc, setMotivoDesc] = useState('')
  const [asesores, setAsesores] = useState<{ id: string; nombre: string }[]>([])
  const [wa, setWa] = useState<DatosWhatsapp | null>(null)
  const [pago, setPago] = useState<{
    metodo_pago: string | null; estado_pago: string; descuento_auto_pct: number; descuento_auto_tipo: string | null
    pago_id_transaccion?: string | null
  } | null>(null)

  const cargar = useCallback(async () => {
    const { data, error: e } = await supabase.rpc('panel_detalle', { p_id: id })
    if (e) setError(mensajeError(e))
    else setS(data as DetalleSolicitud)
  }, [id])

  useEffect(() => {
    cargar()
    supabase.rpc('panel_pago', { p_id: id }).then(({ data }) => setPago(data as typeof pago))
    supabase.rpc('panel_whatsapp', { p_id: id }).then(({ data, error: e }) => setWa(e ? null : (data as DatosWhatsapp)))
  }, [cargar, id, s?.asignada_a_mi])

  useEffect(() => {
    if (rol !== 'coordinadora') return
    supabase.rpc('panel_asesores').then(({ data }) => setAsesores((data ?? []) as typeof asesores))
  }, [rol])

  const ejecutar = async (accion: PromiseLike<{ error: { message: string } | null }>) => {
    setError('')
    const { error: e } = await accion
    if (e) setError(mensajeError(e))
    await cargar()
  }

  if (error && !s) return <p role="alert" className="rounded-md bg-peligro-fondo p-3 text-peligro">{error}</p>
  if (!s) return <p>Cargando…</p>

  const opera = rol === 'coordinadora' || s.asignada_a_mi === true
  const siguiente = SIGUIENTE[s.estado]

  const perder = (e: FormEvent) => {
    e.preventDefault()
    ejecutar(supabase.rpc('panel_cambiar_estado', { p_id: id, p_estado: 'perdida', p_motivo: motivo }))
  }
  // El enlace abre WhatsApp en el mismo clic; la persona revisa el mensaje y lo envía.
  const marcarPrecioEnviado = async () => {
    setError('')
    if (s.estado === 'recibida') {
      const r = await supabase.rpc('panel_cambiar_estado', { p_id: id, p_estado: 'en_revision' })
      if (r.error) {
        setError(mensajeError(r.error))
        return
      }
    }
    await ejecutar(supabase.rpc('panel_cambiar_estado', { p_id: id, p_estado: 'precio_enviado' }))
  }

  const saludo = `Hola ${s.nombre}, te escribimos de Carsystem Repuestos por tu solicitud ${s.codigo}.`
  const faltantes = wa?.items.filter((i) => !i.alcanza) ?? []
  const todoDisponible = wa !== null && faltantes.length === 0
  const lista = (wa?.items ?? []).map((i) => `${i.producto} x${i.cantidad}`).join(', ')
  const pagoTexto = pago?.metodo_pago === 'contra_entrega' ? 'Pagas al recibir.' : ''

  const pedirDescuento = (e: FormEvent) => {
    e.preventDefault()
    ejecutar(supabase.rpc('descuento_solicitar', { p_id: id, p_porcentaje: Number(pct), p_motivo: motivoDesc }))
    setPct('')
    setMotivoDesc('')
  }

  return (
    <div className="max-w-3xl space-y-4">
      <Link to="/panel" className="text-sm underline">← Volver a la bandeja</Link>
      <h1 className="text-2xl">Solicitud <span className="font-mono text-xl">{s.codigo}</span></h1>
      {error && <p role="alert" className="rounded-md bg-peligro-fondo p-3 text-peligro">{error}</p>}

      <section className="tarjeta grid gap-3 p-4 sm:grid-cols-2">
        <div>
          <p className="text-sm text-suave">Cliente</p>
          <p className="font-semibold break-words">{s.nombre}</p>
          <p>{s.telefono}</p>
          <p className="text-sm break-words">{s.tipo_cliente} · {s.vehiculo}</p>
          <p className="text-sm text-suave">{CANALES[s.canal]}{s.campana_origen ? ` · ${s.campana_origen}` : ''}</p>
        </div>
        <div className="text-sm">
          <p className="text-suave">Estado</p>
          <p className="text-lg font-bold">{ESTADOS[s.estado]}</p>
          {s.motivo_perdida && <p className="break-words">Motivo: {s.motivo_perdida}</p>}
          <p className="mt-1">Recibida: {fecha(s.recibida_at)}</p>
          <p>Primera respuesta: {fecha(s.primera_respuesta_at)}</p>
          <p>Precio enviado: {fecha(s.precio_enviado_at)}</p>
          {pago?.metodo_pago && (
            <p className="mt-1 font-semibold">
              Pago: {pago.metodo_pago === 'contra_entrega' ? 'Contra entrega' : `Carsystem Pay (${pago.estado_pago.replace('_simulado', '')})`}
            </p>
          )}
          {pago?.pago_id_transaccion && <p className="text-sm text-suave break-all">Transacción: {pago.pago_id_transaccion}</p>}
          {pago?.descuento_auto_tipo && <p>Descuento automático: {pago.descuento_auto_tipo} {pago.descuento_auto_pct} %</p>}
        </div>
      </section>

      <section className="tarjeta p-4">
        <h2 className="text-lg">Productos</h2>
        <ul className="mt-2 divide-y divide-linea">
          {s.items.map((i) => (
            <li key={i.id} className="flex flex-wrap justify-between gap-2 py-2">
              <span>
                {i.producto} × {i.cantidad}
                <span className="ml-2 text-sm text-suave">
                  {i.disponible === null ? 'Bodega sin confirmar' : i.disponible ? 'Confirmado por bodega' : 'Sin disponibilidad'}
                </span>
              </span>
              <span className="font-semibold">{cop(i.precio_unitario_cop * i.cantidad)}</span>
            </li>
          ))}
        </ul>
        <dl className="mt-2 space-y-1 border-t border-linea pt-2 text-right">
          <div>Subtotal: {cop(s.subtotal_cop)}</div>
          <div>Descuento: {cop(s.descuento_cop)}</div>
          <div className="text-lg font-bold">Total: {cop(s.total_cop)}</div>
        </dl>
      </section>

      {wa && (
        <section className="tarjeta space-y-3 p-4">
          <h2 className="text-lg">WhatsApp al cliente</h2>
          <ul className="text-sm">
            {wa.items.map((i) => (
              <li key={i.sku} className={i.alcanza ? 'text-ok' : 'font-semibold text-peligro'}>
                {i.alcanza ? 'Hay stock' : 'No alcanza el stock'}: {i.producto} × {i.cantidad}
              </li>
            ))}
          </ul>
          <p className="text-sm text-suave">El botón abre WhatsApp con el mensaje listo. Revísalo y presiona enviar.</p>
          <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
            {['recibida', 'en_revision'].includes(s.estado) && (
              <>
                {todoDisponible && (
                  <a
                    className="btn-primario" target="_blank" rel="noopener noreferrer" onClick={marcarPrecioEnviado}
                    href={enlaceCliente(wa.telefono, `${saludo} Confirmamos que tenemos disponible: ${lista}. Valor: ${cop(s.total_cop)}. El IVA y el domicilio te los confirmamos por aquí. ${pagoTexto} ¿Confirmas tu pedido para enviarlo?`)}
                  >
                    Confirmar disponibilidad y enviar precio
                  </a>
                )}
                {faltantes.length > 0 && (
                  <a
                    className="btn-peligro" target="_blank" rel="noopener noreferrer"
                    href={enlaceCliente(wa.telefono, `${saludo} Por ahora no tenemos disponible: ${faltantes.map((i) => i.producto).join(', ')}. ¿Quieres que te avisemos cuando llegue o te ofrecemos una alternativa?`)}
                  >
                    Avisar que no hay disponibilidad
                  </a>
                )}
              </>
            )}
            {s.estado === 'precio_enviado' && (
              <a className="btn-secundario" target="_blank" rel="noopener noreferrer" href={enlaceCliente(wa.telefono, `${saludo} ¿Pudiste revisar el precio de ${cop(s.total_cop)}? Quedamos atentos para enviarte tu pedido.`)}>
                Recordar el precio
              </a>
            )}
            {s.estado === 'aprobada' && (
              <a className="btn-secundario" target="_blank" rel="noopener noreferrer" href={enlaceCliente(wa.telefono, `${saludo} Tu pedido quedó confirmado y lo estamos alistando. ${pagoTexto}`)}>
                Avisar que se está alistando
              </a>
            )}
            {['alistada', 'en_ruta'].includes(s.estado) && (
              <a className="btn-secundario" target="_blank" rel="noopener noreferrer" href={enlaceCliente(wa.telefono, `${saludo} Tu pedido va en camino. ${pagoTexto}`)}>
                Avisar que va en camino
              </a>
            )}
            {s.estado === 'entregada' && (
              <a className="btn-secundario" target="_blank" rel="noopener noreferrer" href={enlaceCliente(wa.telefono, `${saludo} Tu pedido figura como entregado. ¡Gracias por tu compra!`)}>
                Agradecer la compra
              </a>
            )}
          </div>
        </section>
      )}

      {opera && (
        <section className="tarjeta space-y-4 p-4">
          <h2 className="text-lg">Acciones</h2>
          {siguiente && (
            <button className="btn-primario" onClick={() => ejecutar(supabase.rpc('panel_cambiar_estado', { p_id: id, p_estado: siguiente }))}>
              Pasar a {ESTADOS[siguiente]}
            </button>
          )}
          {PUEDE_PERDERSE.includes(s.estado) && (
            <form className="flex flex-col gap-2 sm:flex-row sm:items-end" onSubmit={perder}>
              <div className="flex-1">
                <label className="etiqueta" htmlFor="motivo">Marcar como perdida (motivo obligatorio)</label>
                <select id="motivo" className="campo" required value={motivo} onChange={(e) => setMotivo(e.target.value)}>
                  <option value="">Selecciona…</option>
                  {MOTIVOS.map((m) => <option key={m}>{m}</option>)}
                </select>
              </div>
              <button className="btn-peligro" disabled={!motivo}>Marcar perdida</button>
            </form>
          )}
        </section>
      )}

      {rol === 'coordinadora' && (
        <section className="tarjeta p-4">
          <label className="etiqueta" htmlFor="asesor">Asignar a</label>
          <select
            id="asesor" className="campo" value={s.asesor_id ?? ''}
            onChange={(e) => e.target.value && ejecutar(supabase.rpc('panel_asignar', { p_id: id, p_asesor: e.target.value }))}
          >
            <option value="">Sin asignar</option>
            {asesores.map((a) => <option key={a.id} value={a.id}>{a.nombre}</option>)}
          </select>
        </section>
      )}

      <section className="tarjeta p-4">
        <h2 className="text-lg">Descuentos</h2>
        <p className="text-sm text-suave">Solo la coordinadora los aprueba.</p>
        <ul className="mt-2 space-y-1 text-sm">
          {s.descuentos.map((d) => (
            <li key={d.id} className="break-words">{d.porcentaje} % · {d.motivo} · <strong>{d.estado}</strong></li>
          ))}
        </ul>
        {opera && ['recibida', 'en_revision'].includes(s.estado) && (
          <form className="mt-3 grid gap-2 sm:grid-cols-[8rem_1fr_auto] sm:items-end" onSubmit={pedirDescuento}>
            <div>
              <label className="etiqueta" htmlFor="pct">%</label>
              <input id="pct" className="campo" type="number" min="0.01" max="100" step="0.01" required value={pct} onChange={(e) => setPct(e.target.value)} />
            </div>
            <div>
              <label className="etiqueta" htmlFor="mdesc">Motivo</label>
              <input id="mdesc" className="campo" required minLength={3} maxLength={200} value={motivoDesc} onChange={(e) => setMotivoDesc(e.target.value)} />
            </div>
            <button className="btn-secundario">Solicitar</button>
          </form>
        )}
      </section>
    </div>
  )
}

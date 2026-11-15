import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { ESTADOS, fecha, mensajeError } from '../../lib/formato'
import { supabase } from '../../lib/supabase'

type ItemCola = { id: string; sku: string; producto: string; cantidad: number; disponible: boolean | null; ubicacion: string }
type Cola = { id: string; referencia: string; estado: string; recibida_at: string; items: ItemCola[] }
type Stock = { sku: string; producto: string; ubicacion: string; minimo: number; saldo: number }

const SIGUIENTE: Record<string, { estado: string; texto: string }[]> = {
  aprobada: [{ estado: 'alistada', texto: 'Marcar alistada' }],
  alistada: [
    { estado: 'en_ruta', texto: 'Enviar a ruta' },
    { estado: 'entregada', texto: 'Entregada en mostrador' },
  ],
  en_ruta: [{ estado: 'entregada', texto: 'Marcar entregada' }],
}

export default function Bodega() {
  const [cola, setCola] = useState<Cola[]>([])
  const [stock, setStock] = useState<Stock[]>([])
  const [error, setError] = useState('')
  const [sku, setSku] = useState('')
  const [tipo, setTipo] = useState('entrada')
  const [cantidad, setCantidad] = useState('')
  const [motivo, setMotivo] = useState('')

  const cargar = useCallback(async () => {
    const [c, s] = await Promise.all([supabase.rpc('bodega_cola'), supabase.rpc('bodega_stock')])
    if (c.error || s.error) {
      setError(mensajeError(c.error ?? s.error))
      return
    }
    setCola((c.data ?? []) as Cola[])
    setStock((s.data ?? []) as Stock[])
  }, [])

  useEffect(() => {
    cargar()
  }, [cargar])

  const ejecutar = async (accion: PromiseLike<{ error: { message: string } | null }>) => {
    setError('')
    const { error: e } = await accion
    if (e) setError(mensajeError(e))
    await cargar()
  }

  const registrar = async (e: FormEvent) => {
    e.preventDefault()
    await ejecutar(supabase.rpc('bodega_registrar_movimiento', { p_sku: sku, p_cantidad: Number(cantidad), p_tipo: tipo, p_motivo: motivo }))
    setCantidad('')
    setMotivo('')
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl">Cola de bodega</h1>
        {error && <p role="alert" className="mt-3 rounded-md bg-peligro-fondo p-3 text-peligro">{error}</p>}
        {cola.length === 0 && <p className="mt-2">No hay solicitudes en curso.</p>}
        <ul className="mt-3 space-y-3">
          {cola.map((s) => (
            <li key={s.id} className="tarjeta p-4">
              <p className="flex flex-wrap items-center gap-2">
                <span className="font-mono font-semibold">{s.referencia}</span>
                <span className="sello bg-papel">{ESTADOS[s.estado]}</span>
                <span className="text-sm text-suave">{fecha(s.recibida_at)}</span>
              </p>
              <ul className="mt-2 divide-y divide-linea">
                {s.items.map((i) => (
                  <li key={i.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                    <span>
                      {i.producto} × {i.cantidad}
                      <span className="block text-sm text-suave">{i.sku} · {i.ubicacion}</span>
                    </span>
                    {['alistada', 'en_ruta'].includes(s.estado) ? (
                      <span className="text-sm text-suave">Confirmado</span>
                    ) : (
                      <span className="flex gap-2">
                        <button className={i.disponible === true ? 'btn-primario' : 'btn-secundario'} onClick={() => ejecutar(supabase.rpc('bodega_confirmar_item', { p_item: i.id, p_disponible: true }))}>Hay</button>
                        <button className={i.disponible === false ? 'btn-peligro' : 'btn-secundario'} onClick={() => ejecutar(supabase.rpc('bodega_confirmar_item', { p_item: i.id, p_disponible: false }))}>No hay</button>
                      </span>
                    )}
                  </li>
                ))}
              </ul>
              {(SIGUIENTE[s.estado] ?? []).length > 0 && (
                <div className="mt-2 flex flex-wrap gap-2">
                  {SIGUIENTE[s.estado].map((a) => (
                    <button key={a.estado} className="btn-primario" onClick={() => ejecutar(supabase.rpc('panel_cambiar_estado', { p_id: s.id, p_estado: a.estado }))}>{a.texto}</button>
                  ))}
                </div>
              )}
            </li>
          ))}
        </ul>
      </div>

      <section className="tarjeta p-4">
        <h2 className="text-lg">Registrar movimiento</h2>
        <form className="mt-2 grid gap-3 sm:grid-cols-2 lg:grid-cols-5 lg:items-end" onSubmit={registrar}>
          <div>
            <label className="etiqueta" htmlFor="sku">Producto</label>
            <select id="sku" className="campo" required value={sku} onChange={(e) => setSku(e.target.value)}>
              <option value="">Selecciona…</option>
              {stock.map((p) => <option key={p.sku} value={p.sku}>{p.sku}</option>)}
            </select>
          </div>
          <div>
            <label className="etiqueta" htmlFor="tipom">Tipo</label>
            <select id="tipom" className="campo" value={tipo} onChange={(e) => setTipo(e.target.value)}>
              <option value="entrada">Entrada</option>
              <option value="salida">Salida</option>
              <option value="ajuste">Ajuste (+/−)</option>
            </select>
          </div>
          <div>
            <label className="etiqueta" htmlFor="cant">Cantidad</label>
            <input id="cant" className="campo" type="number" step="1" required value={cantidad} onChange={(e) => setCantidad(e.target.value)} />
          </div>
          <div>
            <label className="etiqueta" htmlFor="mmot">Motivo</label>
            <input id="mmot" className="campo" required minLength={3} maxLength={200} value={motivo} onChange={(e) => setMotivo(e.target.value)} />
          </div>
          <button className="btn-primario">Registrar</button>
        </form>
      </section>

      <section className="tarjeta overflow-x-auto p-4">
        <h2 className="text-lg">Stock actual</h2>
        <table className="mt-2 w-full min-w-96 text-sm">
          <thead>
            <tr className="border-b border-linea text-left text-suave">
              <th className="py-2 font-semibold">Producto</th>
              <th className="font-semibold">Ubicación</th>
              <th className="text-right font-semibold">Saldo</th>
              <th className="text-right font-semibold">Mínimo</th>
            </tr>
          </thead>
          <tbody>
            {stock.map((p) => (
              <tr key={p.sku} className="border-b border-linea last:border-0">
                <td className="py-2">{p.sku} · {p.producto}</td>
                <td>{p.ubicacion}</td>
                <td className={`text-right font-semibold ${p.saldo <= p.minimo ? 'text-peligro' : ''}`}>{p.saldo}</td>
                <td className="text-right">{p.minimo}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  )
}

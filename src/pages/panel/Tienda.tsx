import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { cop, mensajeError } from '../../lib/formato'
import { supabase } from '../../lib/supabase'

type Producto = {
  sku: string; nombre: string; categoria: string; precio_cop: number; marca: string; referencia: string
  especificacion: string; compatibilidad_texto: string; garantia_meses: number; stock_minimo: number
  ubicacion: string; activo: boolean; saldo: number
}

const VACIO = {
  sku: '', nombre: '', categoria: '', precio_cop: '', marca: '', referencia: '', especificacion: '',
  compatibilidad_texto: '', garantia_meses: '0', stock_minimo: '0', ubicacion: '',
}
type Formulario = typeof VACIO

const CAMPOS: { k: keyof Formulario; t: string; tipo?: string }[] = [
  { k: 'sku', t: 'SKU (ej.: FR-103)' },
  { k: 'nombre', t: 'Nombre' },
  { k: 'categoria', t: 'Categoría' },
  { k: 'marca', t: 'Marca' },
  { k: 'referencia', t: 'Referencia' },
  { k: 'precio_cop', t: 'Precio al detal (COP)', tipo: 'number' },
  { k: 'garantia_meses', t: 'Garantía (meses)', tipo: 'number' },
  { k: 'stock_minimo', t: 'Stock mínimo', tipo: 'number' },
  { k: 'ubicacion', t: 'Ubicación' },
  { k: 'especificacion', t: 'Especificación' },
  { k: 'compatibilidad_texto', t: 'Compatibilidad (texto)' },
]

export default function Tienda() {
  const [productos, setProductos] = useState<Producto[]>([])
  const [error, setError] = useState('')
  const [form, setForm] = useState<Formulario | null>(null)
  const [editando, setEditando] = useState(false)
  const [mov, setMov] = useState<{ sku: string; tipo: string; cantidad: string; motivo: string } | null>(null)
  const [busqueda, setBusqueda] = useState('')

  const cargar = useCallback(async () => {
    const { data, error: e } = await supabase.rpc('dueno_productos')
    if (e) setError(mensajeError(e))
    else setProductos((data ?? []) as Producto[])
  }, [])

  useEffect(() => {
    cargar()
  }, [cargar])

  const ejecutar = async (accion: PromiseLike<{ error: { message: string } | null }>) => {
    setError('')
    const { error: e } = await accion
    if (e) setError(mensajeError(e))
    await cargar()
    return !e
  }

  const editar = (p: Producto) => {
    setEditando(true)
    setForm({
      sku: p.sku, nombre: p.nombre, categoria: p.categoria, precio_cop: String(p.precio_cop), marca: p.marca,
      referencia: p.referencia, especificacion: p.especificacion, compatibilidad_texto: p.compatibilidad_texto,
      garantia_meses: String(p.garantia_meses), stock_minimo: String(p.stock_minimo), ubicacion: p.ubicacion,
    })
    window.scrollTo({ top: 0 })
  }

  const guardar = async (e: FormEvent) => {
    e.preventDefault()
    if (await ejecutar(supabase.rpc('dueno_guardar_producto', { p: form }))) setForm(null)
  }

  const registrarMovimiento = async (e: FormEvent) => {
    e.preventDefault()
    if (!mov) return
    const hecho = await ejecutar(
      supabase.rpc('bodega_registrar_movimiento', { p_sku: mov.sku, p_cantidad: Number(mov.cantidad), p_tipo: mov.tipo, p_motivo: mov.motivo }),
    )
    if (hecho) setMov(null)
  }

  const q = busqueda.trim().toLowerCase()
  const lista = productos.filter((p) => !q || `${p.sku} ${p.nombre} ${p.referencia} ${p.marca}`.toLowerCase().includes(q))

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl">Productos y stock</h1>
        <button className="btn-primario" onClick={() => { setEditando(false); setForm(VACIO) }}>Agregar producto</button>
      </div>
      {error && <p role="alert" className="rounded-md bg-peligro-fondo p-3 text-peligro">{error}</p>}

      {form && (
        <form className="tarjeta grid gap-3 p-4 sm:grid-cols-2" onSubmit={guardar}>
          <h2 className="text-lg sm:col-span-2">{editando ? `Editar ${form.sku}` : 'Nuevo producto'}</h2>
          {CAMPOS.map((c) => (
            <div key={c.k}>
              <label className="etiqueta" htmlFor={`f-${c.k}`}>{c.t}</label>
              <input
                id={`f-${c.k}`} className="campo" type={c.tipo ?? 'text'} min={c.tipo ? 0 : undefined}
                maxLength={c.tipo ? undefined : 300}
                readOnly={c.k === 'sku' && editando}
                value={form[c.k]} onChange={(e) => setForm({ ...form, [c.k]: e.target.value })}
              />
            </div>
          ))}
          {!editando && <p className="text-sm text-suave sm:col-span-2">Un producto nuevo aparece como "Confirmar con asesor" y sin stock hasta que registres una entrada.</p>}
          <div className="flex gap-2 sm:col-span-2">
            <button className="btn-primario">Guardar</button>
            <button type="button" className="btn-secundario" onClick={() => setForm(null)}>Cancelar</button>
          </div>
        </form>
      )}

      <div>
        <label className="etiqueta" htmlFor="buscar">Buscar producto</label>
        <input id="buscar" className="campo" maxLength={80} value={busqueda} onChange={(e) => setBusqueda(e.target.value)} />
      </div>

      <ul className="space-y-3">
        {lista.map((p) => (
          <li key={p.sku} className={`tarjeta p-4 ${p.activo ? '' : 'opacity-60'}`}>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="font-semibold break-words">{p.nombre} {!p.activo && <span className="sello bg-peligro-fondo text-peligro">Fuera del catálogo</span>}</p>
                <p className="text-sm text-suave">{p.sku} · {p.marca} · {p.referencia} · {p.ubicacion}</p>
                <p className="mt-1">
                  <strong>{cop(p.precio_cop)}</strong>
                  <span className={`ml-3 text-sm ${p.saldo <= p.stock_minimo ? 'font-semibold text-peligro' : ''}`}>Stock: {p.saldo} (mínimo {p.stock_minimo})</span>
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button className="btn-secundario" onClick={() => setMov({ sku: p.sku, tipo: 'entrada', cantidad: '', motivo: '' })}>Agregar o quitar stock</button>
                <button className="btn-secundario" onClick={() => editar(p)}>Editar</button>
                <button className={p.activo ? 'btn-peligro' : 'btn-secundario'} onClick={() => ejecutar(supabase.rpc('dueno_producto_activo', { p_sku: p.sku, p_activo: !p.activo }))}>
                  {p.activo ? 'Quitar del catálogo' : 'Volver a publicar'}
                </button>
              </div>
            </div>
            {mov?.sku === p.sku && (
              <form className="mt-3 grid gap-2 border-t border-linea pt-3 sm:grid-cols-[10rem_7rem_1fr_auto] sm:items-end" onSubmit={registrarMovimiento}>
                <div>
                  <label className="etiqueta" htmlFor="m-tipo">Tipo</label>
                  <select id="m-tipo" className="campo" value={mov.tipo} onChange={(e) => setMov({ ...mov, tipo: e.target.value })}>
                    <option value="entrada">Agregar stock</option>
                    <option value="salida">Quitar stock</option>
                  </select>
                </div>
                <div>
                  <label className="etiqueta" htmlFor="m-cant">Cantidad</label>
                  <input id="m-cant" className="campo" type="number" min="1" required value={mov.cantidad} onChange={(e) => setMov({ ...mov, cantidad: e.target.value })} />
                </div>
                <div>
                  <label className="etiqueta" htmlFor="m-mot">Motivo</label>
                  <input id="m-mot" className="campo" required minLength={3} maxLength={200} value={mov.motivo} onChange={(e) => setMov({ ...mov, motivo: e.target.value })} />
                </div>
                <button className="btn-primario">Guardar</button>
              </form>
            )}
          </li>
        ))}
      </ul>
    </div>
  )
}

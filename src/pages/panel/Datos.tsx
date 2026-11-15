import { useEffect, useMemo, useState } from 'react'
import { descargarExcel, tituloColumna, valorCelda, type FilaExcel, type HojaExcel } from '../../lib/excel'
import { mensajeError } from '../../lib/formato'
import { supabase } from '../../lib/supabase'

type Conjuntos = Record<string, FilaExcel[]>

const PESTANAS: { id: string; nombre: string }[] = [
  { id: 'resumen', nombre: 'Resumen' },
  { id: 'compras', nombre: 'Compras tienda' },
  { id: 'cotizaciones', nombre: 'Cotizaciones' },
  { id: 'ventas', nombre: 'Ventas' },
  { id: 'inventario', nombre: 'Inventario' },
  { id: 'productos', nombre: 'Productos' },
  { id: 'campanas', nombre: 'Campañas' },
  { id: 'publicaciones', nombre: 'Publicaciones' },
  { id: 'pqr', nombre: 'PQR' },
]

const suma = (filas: FilaExcel[], k: string) => filas.reduce((s, f) => s + (Number(f[k]) || 0), 0)
const contar = (filas: FilaExcel[], p: (f: FilaExcel) => boolean) => filas.filter(p).length

function Tabla({ filas }: { filas: FilaExcel[] }) {
  const [q, setQ] = useState('')
  const texto = q.trim().toLowerCase()
  const visibles = texto ? filas.filter((f) => JSON.stringify(f).toLowerCase().includes(texto)) : filas
  if (filas.length === 0) return <p className="mt-3 text-suave">Sin registros todavía.</p>
  const columnas = Object.keys(filas[0])

  return (
    <div className="mt-3">
      <label className="etiqueta" htmlFor="filtro">Buscar en esta tabla</label>
      <input id="filtro" className="campo max-w-sm" maxLength={80} value={q} onChange={(e) => setQ(e.target.value)} />
      <p className="mt-2 text-sm text-suave">{visibles.length} de {filas.length} filas</p>
      <div className="tarjeta mt-1 max-h-[32rem] overflow-auto">
        <table className="w-full text-sm">
          <thead>
            <tr>
              {columnas.map((c) => (
                <th key={c} scope="col" className="sticky top-0 border-b border-linea bg-papel px-3 py-2 text-left font-semibold whitespace-nowrap">
                  {tituloColumna(c)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {visibles.map((f, i) => (
              <tr key={i} className="border-b border-linea last:border-0">
                {columnas.map((c) => {
                  const v = valorCelda(f[c])
                  return (
                    <td key={c} className={`max-w-xs px-3 py-2 align-top ${typeof v === 'number' ? 'text-right tabular-nums' : ''}`}>
                      {v ?? '—'}
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

export default function Datos() {
  const [datos, setDatos] = useState<Conjuntos | null>(null)
  const [compras, setCompras] = useState<FilaExcel[]>([])
  const [pestana, setPestana] = useState('resumen')
  const [error, setError] = useState('')
  const [generando, setGenerando] = useState(false)

  useEffect(() => {
    Promise.all([supabase.rpc('dueno_datos'), supabase.rpc('dueno_compras')]).then(([d, c]) => {
      if (d.error || c.error) setError(mensajeError(d.error ?? c.error))
      else {
        setDatos(d.data as Conjuntos)
        setCompras((c.data ?? []) as FilaExcel[])
      }
    })
  }, [])

  const resumen = useMemo<FilaExcel[]>(() => {
    if (!datos) return []
    const q = datos.cotizaciones ?? []
    const estado = (e: string) => (f: FilaExcel) => f.estado === e
    const terminadas = contar(compras, estado('entregada'))
    const perdidas = contar(compras, estado('perdida'))
    return [
      { indicador: 'Compras que empezaron', 'histórico_jul-sep_2026': q.length, tienda_actual: compras.length },
      { indicador: 'Terminaron en venta o entrega', 'histórico_jul-sep_2026': contar(q, estado('Ganada')), tienda_actual: terminadas },
      { indicador: 'Se perdieron', 'histórico_jul-sep_2026': contar(q, estado('Perdida')), tienda_actual: perdidas },
      { indicador: 'Siguen en curso', 'histórico_jul-sep_2026': 0, tienda_actual: compras.length - terminadas - perdidas },
    ]
  }, [datos, compras])

  const vistas = useMemo<FilaExcel[]>(
    () =>
      (datos?.campanas ?? []).map((c) => ({
        campana: c.nombre, canal: c.canal, vistas_alcance: c.alcance, clics: c.clics, mensajes: c.mensajes_recibidos_plataforma,
        cotizaciones: c.cotizaciones_con_origen, ventas: c.ventas_con_origen, valor_ventas_cop: c.valor_ventas_con_origen_cop,
      })),
    [datos],
  )

  if (error) return <p role="alert" className="rounded-md bg-peligro-fondo p-3 text-peligro">{error}</p>
  if (!datos) return <p>Cargando…</p>

  const descargar = async () => {
    setGenerando(true)
    setError('')
    const hojas: HojaExcel[] = [
      { nombre: 'Resumen', filas: resumen },
      { nombre: 'Vistas por campaña', filas: vistas },
      { nombre: 'Compras tienda', filas: compras },
      ...PESTANAS.filter((p) => datos[p.id]).map((p) => ({ nombre: p.nombre, filas: datos[p.id] })),
    ]
    try {
      await descargarExcel(hojas, 'carsystem-datos.xlsx')
    } catch {
      setError('No se pudo generar el Excel.')
    }
    setGenerando(false)
  }

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl">Datos del negocio</h1>
        <button className="btn-primario" onClick={descargar} disabled={generando}>
          {generando ? 'Generando…' : 'Descargar Excel'}
        </button>
      </div>

      <div className="mt-3 flex gap-1 overflow-x-auto border-b border-linea" role="tablist">
        {PESTANAS.map((p) => (
          <button
            key={p.id} type="button" role="tab" aria-selected={pestana === p.id} onClick={() => setPestana(p.id)}
            className={`min-h-11 border-b-2 px-3 text-sm font-semibold whitespace-nowrap ${pestana === p.id ? 'border-senal text-tinta' : 'border-transparent text-suave'}`}
          >
            {p.nombre}
          </button>
        ))}
      </div>

      {pestana === 'resumen' && (
        <>
          <h2 className="mt-4 text-lg">Compras: cuántas empezaron y cuántas terminaron</h2>
          <Tabla filas={resumen} />
          <h2 className="mt-6 text-lg">Vistas por campaña</h2>
          <p className="text-sm text-suave">
            Total: {suma(vistas, 'vistas_alcance').toLocaleString('es-CO')} vistas y {suma(vistas, 'clics').toLocaleString('es-CO')} clics. Datos de redes y Google de julio a septiembre de 2026.
          </p>
          <Tabla filas={vistas} />
        </>
      )}
      {pestana === 'compras' && <Tabla key="compras" filas={compras} />}
      {pestana !== 'resumen' && pestana !== 'compras' && <Tabla key={pestana} filas={datos[pestana] ?? []} />}
    </div>
  )
}

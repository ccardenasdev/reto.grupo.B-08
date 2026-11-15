import { useEffect, useState } from 'react'
import { supabase } from './supabase'

export type Compatibilidad = {
  marca: string | null
  modelo: string | null
  anio_desde: number | null
  anio_hasta: number | null
  motor: string | null
  condicion: string | null
  requiere_asesor: boolean
}

// Coincide con las columnas de la vista pública: no existe saldo, costo ni proveedor.
export type Producto = {
  sku: string
  nombre: string
  categoria: string
  precio_cop: number
  marca: string
  referencia: string
  especificacion: string
  garantia_meses: number
  compatibilidad_texto: string
  disponibilidad: 'Disponible' | 'Pocas unidades' | 'Confirmar con asesor'
  requiere_asesor: boolean
  compatibilidades: Compatibilidad[]
}

export type Filtros = { texto: string; marca: string; modelo: string; anio: string }

const normalizar = (s: string) =>
  s.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().trim()

/** Fila aplicable al vehículo. Un dato ausente no descarta: queda para confirmar con asesor. */
function filaAplica(c: Compatibilidad, f: Filtros) {
  if (f.marca && c.marca && c.marca !== f.marca) return false
  if (f.modelo && c.modelo && c.modelo !== f.modelo) return false
  if (f.anio) {
    const anio = Number(f.anio)
    if (c.anio_desde !== null && anio < c.anio_desde) return false
    if (c.anio_hasta !== null && anio > c.anio_hasta) return false
  }
  return true
}

export function filtrarProductos(productos: Producto[], f: Filtros) {
  const texto = normalizar(f.texto)
  return productos.filter((p) => {
    if (texto && !normalizar(`${p.nombre} ${p.sku} ${p.referencia} ${p.marca}`).includes(texto)) return false
    if (f.marca || f.modelo || f.anio) return p.compatibilidades.some((c) => filaAplica(c, f))
    return true
  })
}

export function marcasVehiculo(productos: Producto[]) {
  return [...new Set(productos.flatMap((p) => p.compatibilidades.map((c) => c.marca)).filter(Boolean) as string[])].sort()
}

export function modelosVehiculo(productos: Producto[], marca: string) {
  return [
    ...new Set(
      productos
        .flatMap((p) => p.compatibilidades)
        .filter((c) => !marca || c.marca === marca)
        .map((c) => c.modelo)
        .filter(Boolean) as string[],
    ),
  ].sort()
}

export function aniosVehiculo(productos: Producto[]) {
  const filas = productos.flatMap((p) => p.compatibilidades)
  const desde = Math.min(...filas.map((c) => c.anio_desde ?? 9999))
  const hasta = Math.max(...filas.map((c) => c.anio_hasta ?? 0))
  if (desde === 9999 || hasta === 0) return []
  return Array.from({ length: hasta - desde + 1 }, (_, i) => hasta - i)
}

export function describirFila(c: Compatibilidad) {
  const vehiculo = [c.marca, c.modelo, c.motor].filter(Boolean).join(' ') || 'Varios modelos'
  const anios = c.anio_desde && c.anio_hasta ? ` (${c.anio_desde}–${c.anio_hasta})` : ''
  return `${vehiculo}${anios}`
}

export function useCatalogo() {
  const [productos, setProductos] = useState<Producto[]>([])
  const [cargando, setCargando] = useState(true)
  const [error, setError] = useState(false)

  useEffect(() => {
    let activo = true
    supabase
      .from('catalogo_publico')
      .select('sku,nombre,categoria,precio_cop,marca,referencia,especificacion,garantia_meses,compatibilidad_texto,disponibilidad,requiere_asesor,compatibilidades')
      .order('sku')
      .then(({ data, error: e }) => {
        if (!activo) return
        if (e) setError(true)
        else setProductos((data ?? []) as Producto[])
        setCargando(false)
      })
    return () => {
      activo = false
    }
  }, [])

  return { productos, cargando, error }
}

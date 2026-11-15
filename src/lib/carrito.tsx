import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { LIMITES } from '../../supabase/functions/_shared/validacion'

// Solo guarda SKU y cantidad. Los precios los calcula siempre el servidor.
type Carrito = Record<string, number>
type Contexto = {
  carrito: Carrito
  fijar: (sku: string, cantidad: number) => void
  vaciar: () => void
  unidades: number
  mayorista: boolean
  setMayorista: (v: boolean) => void
}

const CLAVE = 'carsystem.carrito'
const CarritoContexto = createContext<Contexto | null>(null)

function leer(): Carrito {
  try {
    const crudo = JSON.parse(sessionStorage.getItem(CLAVE) ?? '{}') as Record<string, unknown>
    return Object.fromEntries(
      Object.entries(crudo).filter(
        (e): e is [string, number] => Number.isInteger(e[1]) && (e[1] as number) >= 1 && (e[1] as number) <= LIMITES.cantidadMax,
      ),
    )
  } catch {
    return {}
  }
}

export function CarritoProvider({ children }: { children: ReactNode }) {
  const [carrito, setCarrito] = useState<Carrito>(leer)
  const [mayorista, setMayorista] = useState(false)

  useEffect(() => {
    try {
      sessionStorage.setItem(CLAVE, JSON.stringify(carrito))
    } catch {
      /* Sin almacenamiento el carrito vive solo en memoria. */
    }
  }, [carrito])

  const valor = useMemo<Contexto>(
    () => ({
      carrito,
      fijar: (sku, cantidad) =>
        setCarrito((c) => {
          const n = { ...c }
          if (cantidad <= 0) delete n[sku]
          else n[sku] = Math.min(cantidad, LIMITES.cantidadMax)
          return n
        }),
      vaciar: () => setCarrito({}),
      unidades: Object.values(carrito).reduce((a, b) => a + b, 0),
      mayorista,
      setMayorista,
    }),
    [carrito, mayorista],
  )

  return <CarritoContexto.Provider value={valor}>{children}</CarritoContexto.Provider>
}

export function useCarrito() {
  const c = useContext(CarritoContexto)
  if (!c) throw new Error('useCarrito requiere CarritoProvider')
  return c
}

import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { PCT_BIENVENIDA } from '../../supabase/functions/_shared/validacion'
import { useCuenta } from '../lib/cuenta'

const CLAVE = 'carsystem.oferta-cerrada'

function yaCerrada() {
  try {
    return localStorage.getItem(CLAVE) === '1'
  } catch {
    return false
  }
}

export function OfertaBienvenida() {
  const { session, cargando } = useCuenta()
  const [cerrada, setCerrada] = useState(yaCerrada)

  const cerrar = () => {
    setCerrada(true)
    try {
      localStorage.setItem(CLAVE, '1')
    } catch {
      /* Sin almacenamiento la oferta puede volver a aparecer. */
    }
  }

  const visible = !cargando && !session && !cerrada

  useEffect(() => {
    if (!visible) return
    const alPresionar = (e: KeyboardEvent) => e.key === 'Escape' && cerrar()
    window.addEventListener('keydown', alPresionar)
    return () => window.removeEventListener('keydown', alPresionar)
  }, [visible])

  if (!visible) return null

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-tinta/60 p-4">
      <div role="dialog" aria-modal="true" aria-labelledby="oferta-titulo" className="tarjeta w-full max-w-sm overflow-hidden">
        <div className="bg-grafito px-6 py-6 text-white">
          <p className="text-sm font-semibold tracking-wide text-white/70 uppercase">Solo por registrarte</p>
          <p id="oferta-titulo" className="text-5xl font-bold">{PCT_BIENVENIDA} % menos</p>
          <p className="mt-1 text-white/90">en tu primera compra</p>
        </div>
        <div className="space-y-2 p-6">
          <p className="text-sm text-suave">Crea tu cuenta gratis y el descuento se aplica solo al hacer tu primer pedido.</p>
          <Link to="/cuenta?registro=1" onClick={cerrar} className="btn-primario w-full">
            Registrarme
          </Link>
          <button type="button" className="btn-secundario w-full" autoFocus onClick={cerrar}>
            Ahora no
          </button>
        </div>
      </div>
    </div>
  )
}

import { useNavigate } from 'react-router-dom'
import { PCT_MAYORISTA, UMBRAL_MAYORISTA } from '../../supabase/functions/_shared/validacion'
import { useCarrito } from '../lib/carrito'
import { useCuenta } from '../lib/cuenta'

export function InterruptorMayorista() {
  const { mayorista, setMayorista } = useCarrito()
  const { perfil } = useCuenta()
  const navegar = useNavigate()

  const alternar = () => {
    if (!perfil) {
      navegar('/cuenta?registro=1&motivo=mayorista')
      return
    }
    setMayorista(!mayorista)
  }

  return (
    <div className="flex items-center gap-3">
      <button
        type="button"
        role="switch"
        aria-checked={mayorista}
        aria-label="Precio mayorista"
        onClick={alternar}
        className={`relative h-7 w-12 shrink-0 rounded-full transition-colors ${mayorista ? 'bg-senal' : 'bg-suave'}`}
      >
        <span className={`absolute top-1 left-1 size-5 rounded-full bg-white transition-transform ${mayorista ? 'translate-x-5' : ''}`} />
      </button>
      <p className="text-sm">
        <span className="font-semibold">{mayorista ? 'Precio mayorista activo' : 'Precio al detal'}</span>
        <span className="block text-suave">
          Mayorista: {PCT_MAYORISTA} % menos en pedidos de más de {UMBRAL_MAYORISTA} unidades{perfil ? '' : '. Requiere cuenta'}.
        </span>
      </p>
    </div>
  )
}

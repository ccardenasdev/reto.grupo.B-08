import { useLocation } from 'react-router-dom'
import { enlaceTienda, whatsappConfigurado } from '../lib/whatsapp'

export function BotonWhatsapp() {
  const { pathname } = useLocation()
  if (!whatsappConfigurado || pathname.startsWith('/panel')) return null
  return (
    <a
      href={enlaceTienda('Hola, quiero hablar con un asesor de Carsystem Repuestos.')}
      target="_blank"
      rel="noopener noreferrer"
      aria-label="WhatsApp: hablar con un asesor"
      className="fixed right-4 bottom-18 z-40 inline-flex min-h-12 items-center rounded-full bg-wa px-5 text-sm font-bold text-white shadow-lg hover:bg-wa-oscuro sm:bottom-4"
    >
      <span className="sm:hidden">WhatsApp</span>
      <span className="hidden sm:inline">WhatsApp · Hablar con un asesor</span>
    </a>
  )
}

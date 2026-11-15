import type { ReactNode } from 'react'
import { Link, NavLink, useLocation } from 'react-router-dom'
import { useCarrito } from '../lib/carrito'
import { BotonWhatsapp } from './BotonWhatsapp'

const claseNav = ({ isActive }: { isActive: boolean }) =>
  `inline-flex min-h-11 items-center rounded px-2 text-sm font-semibold sm:px-3 ${
    isActive ? 'bg-white/15 text-white' : 'text-white/80 hover:text-white'
  }`

const claseNavMovil = ({ isActive }: { isActive: boolean }) =>
  `flex min-h-14 items-center justify-center px-1 text-center text-xs font-semibold ${
    isActive ? 'bg-white/15 text-white' : 'text-white/80'
  }`

export function Layout({ children }: { children: ReactNode }) {
  const { unidades } = useCarrito()
  const { pathname } = useLocation()
  const enPanel = pathname.startsWith('/panel')
  const etiquetaSolicitud = `Mi solicitud${unidades > 0 ? ` (${unidades})` : ''}`
  return (
    <div className={`flex min-h-screen flex-col ${enPanel ? '' : 'pb-14 sm:pb-0'}`}>
      <p className="bg-senal px-4 py-1.5 text-center text-xs font-semibold text-white">
        Prototipo académico · Bootcamp Estud-IA · datos del caso
      </p>
      <header className="bg-grafito">
        <div className="contenedor flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-2">
          <Link to="/" className="py-2 text-lg font-bold text-white">
            Carsystem <span className="font-normal text-white/70">Repuestos</span>
          </Link>
          <nav aria-label="Principal" className="hidden flex-wrap items-center gap-1 sm:flex">
            <NavLink to="/" end className={claseNav}>
              Catálogo
            </NavLink>
            <NavLink to="/solicitud" className={claseNav}>
              {etiquetaSolicitud}
            </NavLink>
            <NavLink to="/seguimiento" className={claseNav}>
              Seguimiento
            </NavLink>
            <NavLink to="/cuenta" className={claseNav}>
              Mi cuenta
            </NavLink>
          </nav>
        </div>
      </header>
      <main className="flex-1 pt-6 pb-20">{children}</main>
      <BotonWhatsapp />
      {!enPanel && (
        <nav aria-label="Principal en celular" className="nav-movil fixed inset-x-0 bottom-0 z-40 grid grid-cols-4 bg-grafito sm:hidden">
          <NavLink to="/" end className={claseNavMovil}>Catálogo</NavLink>
          <NavLink to="/solicitud" className={claseNavMovil}>{etiquetaSolicitud}</NavLink>
          <NavLink to="/seguimiento" className={claseNavMovil}>Seguimiento</NavLink>
          <NavLink to="/cuenta" className={claseNavMovil}>Mi cuenta</NavLink>
        </nav>
      )}
      <footer className="border-t border-linea py-5 text-sm text-suave">
        <div className="contenedor flex flex-wrap justify-between gap-3">
          <p>El pago en línea es una simulación: no se mueve dinero. Un asesor confirma cada solicitud.</p>
          <p className="flex gap-4">
            <Link className="underline" to="/privacidad">
              Aviso de privacidad
            </Link>
            <Link className="underline" to="/panel">
              Dueño y empleados
            </Link>
          </p>
        </div>
      </footer>
    </div>
  )
}

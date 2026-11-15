import { NavLink, Route, Routes, useNavigate } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import { Login, Mfa } from './Acceso'
import Bandeja from './Bandeja'
import Bodega from './Bodega'
import Datos from './Datos'
import Descuentos from './Descuentos'
import Detalle from './Detalle'
import Indicadores from './Indicadores'
import NuevaSolicitud from './NuevaSolicitud'
import { useSesion, type Rol } from './sesion'
import Tienda from './Tienda'

const ENLACES: Record<Rol, { a: string; texto: string }[]> = {
  asesor: [
    { a: '/panel', texto: 'Bandeja' },
    { a: '/panel/nueva', texto: 'Registrar solicitud' },
  ],
  coordinadora: [
    { a: '/panel', texto: 'Bandeja' },
    { a: '/panel/descuentos', texto: 'Descuentos' },
  ],
  bodega: [{ a: '/panel', texto: 'Bodega' }],
  gerencia: [{ a: '/panel', texto: 'Indicadores' }],
  dueno: [
    { a: '/panel', texto: 'Productos y stock' },
    { a: '/panel/datos', texto: 'Datos y Excel' },
    { a: '/panel/pedidos', texto: 'Pedidos' },
    { a: '/panel/indicadores', texto: 'Indicadores' },
  ],
}

const claseEnlace = ({ isActive }: { isActive: boolean }) =>
  `inline-flex min-h-11 shrink-0 items-center border-b-2 px-3 text-sm font-semibold whitespace-nowrap ${isActive ? 'border-senal text-tinta' : 'border-transparent text-suave'}`

export default function PanelApp() {
  const { estado, refrescar } = useSesion()
  const navegar = useNavigate()
  // Vuelve al inicio para que la siguiente persona no quede en una ruta de otro rol.
  const salir = async () => {
    await supabase.auth.signOut()
    navegar('/panel')
  }

  if (estado.fase === 'cargando') return <p className="contenedor">Cargando…</p>
  if (estado.fase === 'sin_sesion') return <Login />
  if (estado.fase === 'mfa') return <Mfa alCompletar={refrescar} />
  if (estado.fase === 'sin_rol') {
    return (
      <div className="contenedor">
        <p>Esta entrada es solo para el dueño y los empleados. Si eres cliente, ve a Mi cuenta.</p>
        <button className="btn-secundario mt-3" onClick={() => supabase.auth.signOut()}>Salir</button>
      </div>
    )
  }

  const { rol, nombre } = estado
  return (
    <div className="contenedor">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-linea">
        <nav aria-label="Panel" className="flex max-w-full overflow-x-auto">
          {ENLACES[rol].map((e) => (
            <NavLink key={e.a} to={e.a} end className={claseEnlace}>
              {e.texto}
            </NavLink>
          ))}
        </nav>
        <p className="flex items-center gap-3 text-sm text-suave">
          {nombre} · {rol}
          <button className="min-h-11 underline" onClick={salir}>Salir</button>
        </p>
      </div>
      <div className="py-4">
        <Routes>
          {(rol === 'asesor' || rol === 'coordinadora') && (
            <>
              <Route index element={<Bandeja rol={rol} />} />
              <Route path="solicitud/:id" element={<Detalle rol={rol} />} />
            </>
          )}
          {rol === 'asesor' && <Route path="nueva" element={<NuevaSolicitud />} />}
          {rol === 'coordinadora' && <Route path="descuentos" element={<Descuentos />} />}
          {rol === 'bodega' && <Route index element={<Bodega />} />}
          {rol === 'gerencia' && <Route index element={<Indicadores />} />}
          {rol === 'dueno' && (
            <>
              <Route index element={<Tienda />} />
              <Route path="datos" element={<Datos />} />
              <Route path="pedidos" element={<Bandeja rol="coordinadora" />} />
              <Route path="solicitud/:id" element={<Detalle rol="coordinadora" />} />
              <Route path="indicadores" element={<Indicadores />} />
            </>
          )}
          <Route path="*" element={<p>Sin acceso a esta sección.</p>} />
        </Routes>
      </div>
    </div>
  )
}

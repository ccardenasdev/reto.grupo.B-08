import { lazy, Suspense, useEffect } from 'react'
import { Route, Routes, useLocation } from 'react-router-dom'
import { Layout } from './components/Layout'
import { guardarCampanaDesdeUrl } from './lib/campana'
import Catalogo from './pages/Catalogo'
import NoEncontrada from './pages/NoEncontrada'
import Privacidad from './pages/Privacidad'
import Seguimiento from './pages/Seguimiento'
import Solicitud from './pages/Solicitud'
import PanelApp from './pages/panel/PanelApp'

// La cuenta del cliente se descarga aparte, solo al abrirla.
const Cuenta = lazy(() => import('./pages/Cuenta'))
const Verificar = lazy(() => import('./pages/cuenta/Verificar'))
const cargando = <p className="contenedor text-suave">Cargando…</p>

export default function App() {
  const { search } = useLocation()

  useEffect(() => {
    guardarCampanaDesdeUrl(search)
  }, [search])

  return (
    <Layout>
      <Routes>
        <Route path="/" element={<Catalogo />} />
        <Route path="/solicitud" element={<Solicitud />} />
        <Route path="/seguimiento" element={<Seguimiento />} />
        <Route path="/cuenta/verificar" element={<Suspense fallback={cargando}><Verificar /></Suspense>} />
        <Route path="/cuenta" element={<Suspense fallback={cargando}><Cuenta /></Suspense>} />
        <Route path="/privacidad" element={<Privacidad />} />
        <Route path="/panel/*" element={<PanelApp />} />
        <Route path="*" element={<NoEncontrada />} />
      </Routes>
    </Layout>
  )
}

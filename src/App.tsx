import { useEffect } from 'react'
import { Route, Routes, useLocation } from 'react-router-dom'
import { Layout } from './components/Layout'
import { guardarCampanaDesdeUrl } from './lib/campana'
import Catalogo from './pages/Catalogo'
import Cuenta from './pages/Cuenta'
import NoEncontrada from './pages/NoEncontrada'
import Privacidad from './pages/Privacidad'
import Seguimiento from './pages/Seguimiento'
import Solicitud from './pages/Solicitud'
import PanelApp from './pages/panel/PanelApp'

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
        <Route path="/cuenta" element={<Cuenta />} />
        <Route path="/privacidad" element={<Privacidad />} />
        <Route path="/panel/*" element={<PanelApp />} />
        <Route path="*" element={<NoEncontrada />} />
      </Routes>
    </Layout>
  )
}

import { Link } from 'react-router-dom'

export default function NoEncontrada() {
  return (
    <div className="contenedor">
      <h1 className="text-2xl">Página no encontrada</h1>
      <Link to="/" className="mt-3 inline-block underline">
        Volver al catálogo
      </Link>
    </div>
  )
}

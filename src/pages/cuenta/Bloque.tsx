import type { ReactNode } from 'react'

/** Tarjeta con título para las secciones de Mi cuenta. */
export function Bloque({ titulo, detalle, acciones, children }: { titulo: string; detalle?: ReactNode; acciones?: ReactNode; children: ReactNode }) {
  return (
    <section className="tarjeta">
      <header className="flex flex-wrap items-start justify-between gap-3 border-b border-linea px-5 py-4">
        <div className="min-w-0">
          <h2 className="text-lg">{titulo}</h2>
          {detalle && <p className="mt-0.5 text-sm text-suave">{detalle}</p>}
        </div>
        {acciones}
      </header>
      <div className="p-5">{children}</div>
    </section>
  )
}

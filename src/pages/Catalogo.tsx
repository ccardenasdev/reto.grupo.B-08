import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { PCT_MAYORISTA, UMBRAL_MAYORISTA } from '../../supabase/functions/_shared/validacion'
import { InterruptorMayorista } from '../components/InterruptorMayorista'
import { OfertaBienvenida } from '../components/OfertaBienvenida'
import { useCarrito } from '../lib/carrito'
import {
  aniosVehiculo, describirFila, filtrarProductos, marcasVehiculo, modelosVehiculo, useCatalogo,
  type Filtros, type Producto,
} from '../lib/catalogo'
import { cop } from '../lib/formato'
import { supabaseConfigurado } from '../lib/supabase'
import { enlaceTienda, whatsappConfigurado } from '../lib/whatsapp'

const SELLO_DISPONIBILIDAD: Record<Producto['disponibilidad'], string> = {
  Disponible: 'bg-ok-fondo text-ok',
  'Pocas unidades': 'bg-aviso-fondo text-aviso',
  'Confirmar con asesor': 'bg-asesor-fondo text-asesor',
}

function Tarjeta({ p }: { p: Producto }) {
  const { carrito, fijar, mayorista } = useCarrito()
  const cantidad = carrito[p.sku] ?? 0
  const precioMayorista = Math.round(p.precio_cop * (1 - PCT_MAYORISTA / 100))
  return (
    <li className="tarjeta flex flex-col p-4">
      <div className="flex items-start justify-between gap-3">
        <p className="text-xs font-semibold tracking-wide text-suave uppercase">{p.categoria}</p>
        <span className={`sello ${SELLO_DISPONIBILIDAD[p.disponibilidad]}`}>{p.disponibilidad}</span>
      </div>
      <h2 className="mt-1 text-lg leading-snug">{p.nombre}</h2>
      <p className="text-sm text-suave">
        {p.marca} · {p.sku} · Ref. {p.referencia}
      </p>
      <p className="mt-2 text-sm">{p.especificacion}</p>
      <p className="text-sm text-suave">Garantía: {p.garantia_meses} meses</p>

      <div className="mt-3 border-t border-linea pt-3">
        <h3 className="text-sm">Compatibilidad</h3>
        {p.requiere_asesor && (
          <p className="mt-1">
            <span className="sello bg-asesor-fondo text-asesor">Confirmar con asesor</span>
          </p>
        )}
        <ul className="mt-1 space-y-1 text-sm">
          {p.compatibilidades.map((c, i) => (
            <li key={i}>
              {describirFila(c)}
              {c.condicion ? ` · ${c.condicion}` : ''}
              {c.requiere_asesor && !p.requiere_asesor ? (
                <span className="font-semibold text-asesor"> · Confirmar con asesor</span>
              ) : null}
            </li>
          ))}
        </ul>
      </div>

      {whatsappConfigurado && (
        <a
          className="mt-1 inline-flex min-h-11 items-center self-start text-sm font-semibold text-wa underline"
          href={enlaceTienda(`Hola, quiero saber si tienen disponible: ${p.nombre} (${p.sku}, ref. ${p.referencia}). ¿Sirve para mi vehículo?`)}
          target="_blank"
          rel="noopener noreferrer"
        >
          Preguntar por WhatsApp
        </a>
      )}

      <div className="mt-auto flex items-end justify-between gap-3 pt-4">
        <p>
          {mayorista ? (
            <>
              <span className="block text-sm text-suave line-through">{cop(p.precio_cop)}</span>
              <span className="block text-xl font-bold text-senal">{cop(precioMayorista)}</span>
              <span className="block text-xs font-semibold">Más de {UMBRAL_MAYORISTA} unidades por pedido</span>
            </>
          ) : (
            <span className="block text-xl font-bold">{cop(p.precio_cop)}</span>
          )}
          <span className="text-xs text-suave">IVA y domicilio los confirma el asesor</span>
        </p>
        {cantidad === 0 ? (
          <button type="button" className="btn-primario" onClick={() => fijar(p.sku, 1)}>
            Agregar
          </button>
        ) : (
          <div className="flex items-center gap-1" role="group" aria-label={`Cantidad de ${p.nombre}`}>
            <button type="button" className="btn-secundario" aria-label="Quitar una" onClick={() => fijar(p.sku, cantidad - 1)}>
              −
            </button>
            <span className="w-8 text-center font-semibold">{cantidad}</span>
            <button type="button" className="btn-secundario" aria-label="Agregar una" onClick={() => fijar(p.sku, cantidad + 1)}>
              +
            </button>
          </div>
        )}
      </div>
    </li>
  )
}

const VACIO: Filtros = { texto: '', marca: '', modelo: '', anio: '' }

export default function Catalogo() {
  const { productos, cargando, error } = useCatalogo()
  const { unidades } = useCarrito()
  const [f, setF] = useState<Filtros>(VACIO)
  const [filtrosAbiertos, setFiltrosAbiertos] = useState(false)
  const visibleEnCelular = filtrosAbiertos ? '' : 'hidden'

  const marcas = useMemo(() => marcasVehiculo(productos), [productos])
  const modelos = useMemo(() => modelosVehiculo(productos, f.marca), [productos, f.marca])
  const anios = useMemo(() => aniosVehiculo(productos), [productos])
  const lista = useMemo(() => filtrarProductos(productos, f), [productos, f])

  return (
    <div className="contenedor">
      <OfertaBienvenida />
      <h1 className="text-2xl sm:text-3xl">Encuentra el repuesto para tu vehículo</h1>
      <p className="mt-1 max-w-2xl text-suave">
        Busca, arma tu solicitud y un asesor te confirma el precio final y la compatibilidad.
      </p>

      <form className="tarjeta mt-4 grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-4" role="search" onSubmit={(e) => e.preventDefault()}>
        <div className="sm:col-span-2 lg:col-span-4">
          <label className="etiqueta" htmlFor="texto">
            Nombre, SKU o referencia
          </label>
          <input id="texto" className="campo" maxLength={80} value={f.texto} onChange={(e) => setF({ ...f, texto: e.target.value })} placeholder="Ej.: pastillas, FR-101, FT-D1729" />
        </div>
        <button type="button" className="btn-secundario sm:hidden" aria-expanded={filtrosAbiertos} onClick={() => setFiltrosAbiertos(!filtrosAbiertos)}>
          {filtrosAbiertos ? 'Ocultar filtros' : 'Filtrar por vehículo'}
        </button>
        <div className={`${visibleEnCelular} sm:block`}>
          <label className="etiqueta" htmlFor="marca">
            Marca del vehículo
          </label>
          <select id="marca" className="campo" value={f.marca} onChange={(e) => setF({ ...f, marca: e.target.value, modelo: '' })}>
            <option value="">Todas</option>
            {marcas.map((m) => (
              <option key={m}>{m}</option>
            ))}
          </select>
        </div>
        <div className={`${visibleEnCelular} sm:block`}>
          <label className="etiqueta" htmlFor="modelo">
            Línea
          </label>
          <select id="modelo" className="campo" value={f.modelo} onChange={(e) => setF({ ...f, modelo: e.target.value })}>
            <option value="">Todas</option>
            {modelos.map((m) => (
              <option key={m}>{m}</option>
            ))}
          </select>
        </div>
        <div className={`${visibleEnCelular} sm:block`}>
          <label className="etiqueta" htmlFor="anio">
            Año
          </label>
          <select id="anio" className="campo" value={f.anio} onChange={(e) => setF({ ...f, anio: e.target.value })}>
            <option value="">Todos</option>
            {anios.map((a) => (
              <option key={a}>{a}</option>
            ))}
          </select>
        </div>
        <div className={`${filtrosAbiertos ? 'flex' : 'hidden'} items-end sm:flex`}>
          <button type="button" className="btn-secundario w-full" onClick={() => setF(VACIO)}>
            Limpiar filtros
          </button>
        </div>
      </form>

      <div className="tarjeta mt-3 p-4">
        <InterruptorMayorista />
      </div>

      <p className="mt-4 text-sm text-suave">
        Disponibilidad según el conteo físico del 30 de septiembre de 2026 y los movimientos registrados después.
      </p>

      {!supabaseConfigurado && <p className="mt-4 rounded-md bg-aviso-fondo p-3 text-aviso">Falta configurar la conexión con Supabase.</p>}
      {error && <p className="mt-4 rounded-md bg-peligro-fondo p-3 text-peligro">No pudimos cargar el catálogo. Inténtalo de nuevo.</p>}
      {cargando && <p className="mt-4">Cargando catálogo…</p>}
      {!cargando && !error && lista.length === 0 && <p className="mt-4">No encontramos productos con esos filtros. Escríbenos y un asesor te ayuda.</p>}

      <ul className="mt-3 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {lista.map((p) => (
          <Tarjeta key={p.sku} p={p} />
        ))}
      </ul>

      {unidades > 0 && (
        <div className="sticky bottom-34 mt-4 flex justify-end sm:bottom-20">
          <Link to="/solicitud" className="btn-primario shadow-lg">
            Continuar con mi solicitud ({unidades})
          </Link>
        </div>
      )}
    </div>
  )
}

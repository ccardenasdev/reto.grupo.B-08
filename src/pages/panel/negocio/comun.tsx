import { createContext, useCallback, useContext, useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useSearchParams } from 'react-router-dom'

/** "1 fila", "3 filas". */
export const plural = (n: number, uno: string, varios: string) => `${n.toLocaleString('es-CO')} ${n === 1 ? uno : varios}`

export const num = (n: number | null | undefined) => (n === null || n === undefined ? '—' : n.toLocaleString('es-CO'))
export const pct = (n: number | null | undefined, decimales = 1) =>
  n === null || n === undefined ? '—' : `${n.toLocaleString('es-CO', { maximumFractionDigits: decimales })} %`
export const roasTxt = (n: number | null | undefined) =>
  n === null || n === undefined ? '—' : `${n.toLocaleString('es-CO', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}x`

export type Tono = 'neutro' | 'ok' | 'aviso' | 'peligro' | 'asesor'

const TONOS: Record<Tono, string> = {
  neutro: 'bg-papel text-grafito',
  ok: 'bg-ok-fondo text-ok',
  aviso: 'bg-aviso-fondo text-aviso',
  peligro: 'bg-peligro-fondo text-peligro',
  asesor: 'bg-asesor-fondo text-asesor',
}

const TEXTO_TONO: Partial<Record<Tono, string>> = { ok: 'text-ok', aviso: 'text-aviso', peligro: 'text-peligro', asesor: 'text-asesor' }

export function Sello({ tono = 'neutro', children }: { tono?: Tono; children: ReactNode }) {
  return <span className={`sello whitespace-nowrap ${TONOS[tono]}`}>{children}</span>
}

// ——— Iconos ———————————————————————————————————————————————————————————————

const RUTAS = {
  actualizar: 'M20 11a8 8 0 0 0-14.9-4M4 4v3h3M4 13a8 8 0 0 0 14.9 4M20 20v-3h-3',
  ajustes: 'M4 6h9m4 0h3M4 12h3m4 0h9M4 18h11m4 0h1M15 4v4M9 10v4M17 16v4',
  cerrar: 'M6 6l12 12M18 6L6 18',
  buscar: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM20 20l-4-4',
  subir: 'M12 15V4M7 9l5-5 5 5M4 15v4a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-4',
  enviar: 'M21 3L10 14M21 3l-7 18-4-7-7-4z',
  ejecutar: 'M7 5v14l12-7z',
  mas: 'M12 5v14M5 12h14',
  quitar: 'M5 7h14M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3',
  derecha: 'M9 6l6 6-6 6',
  ojo: 'M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z',
  ojoTachado: 'M3 3l18 18M10.6 5.1A10 10 0 0 1 12 5c6.5 0 10 7 10 7a17 17 0 0 1-2.9 3.8M6.6 6.6C3.9 8.3 2 12 2 12s3.5 7 10 7a10 10 0 0 0 5.4-1.6M9.9 9.9a3 3 0 0 0 4.2 4.2',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  circulo: 'M12 20a8 8 0 1 0 0-16 8 8 0 0 0 0 16z',
  escudo: 'M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6zM9 12l2 2 4-4',
  candado: 'M6 11h12v10H6zM8 11V7a4 4 0 0 1 8 0v4',
  correo: 'M3 6h18v12H3zM3 7l9 6 9-6',
  usuario: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0',
  paquete: 'M3 7.5l9-4.5 9 4.5v9L12 21l-9-4.5zM3 7.5l9 4.5 9-4.5M12 12v9',
  salir: 'M14 4h5v16h-5M10 8l-4 4 4 4M6 12h10',
  copiar: 'M9 9h11v11H9zM5 15H4V4h11v1',
  etiqueta: 'M3 12V4h8l10 10-8 8zM7.5 7.5h.01',
  alerta: 'M12 3l10 18H2zM12 10v4M12 17.5h.01',
} as const

export type NombreIcono = keyof typeof RUTAS

/** Icono decorativo: el texto o el aria-label del botón dice qué hace. */
export function Icono({ nombre, className = 'size-4' }: { nombre: NombreIcono; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false" className={className}>
      <path d={RUTAS[nombre]} />
    </svg>
  )
}

// ——— Modal ————————————————————————————————————————————————————————————————

const ENFOCABLES = 'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),summary,[tabindex]:not([tabindex="-1"])'
const ANCHOS = { sm: 'sm:max-w-md', md: 'sm:max-w-2xl', lg: 'sm:max-w-4xl' } as const

// Modales abiertos, del más antiguo al más reciente: Escape y Tab solo los atiende el de arriba.
const pila: number[] = []
let ultimoId = 0

type PropsModal = {
  abierto: boolean
  titulo: ReactNode
  subtitulo?: ReactNode
  alCerrar: () => void
  /** Botones del pie, alineados a la derecha. */
  pie?: ReactNode
  ancho?: keyof typeof ANCHOS
  children: ReactNode
}

/**
 * Diálogo modal accesible: atrapa el foco, cierra con Escape o clic fuera y devuelve el foco
 * a quien lo abrió. En el celular sale desde abajo.
 */
export function Modal(props: PropsModal) {
  return props.abierto ? <ModalAbierto {...props} /> : null
}

function ModalAbierto({ titulo, subtitulo, alCerrar, pie, ancho = 'md', children }: PropsModal) {
  const panel = useRef<HTMLDivElement>(null)
  const cerrar = useRef(alCerrar)
  const idTitulo = useId()
  const idSubtitulo = useId()

  useEffect(() => {
    cerrar.current = alCerrar
  }, [alCerrar])

  useEffect(() => {
    const id = ++ultimoId
    pila.push(id)
    const previo = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const nodo = panel.current
    if (!nodo) return
    const enfocables = () => [...nodo.querySelectorAll<HTMLElement>(ENFOCABLES)]
    ;(nodo.querySelector<HTMLElement>('[data-autofocus]') ?? nodo).focus()

    const tecla = (e: KeyboardEvent) => {
      if (pila[pila.length - 1] !== id) return
      if (e.key === 'Escape') {
        e.preventDefault()
        cerrar.current()
        return
      }
      if (e.key !== 'Tab') return
      const lista = enfocables()
      if (lista.length === 0) {
        e.preventDefault()
        nodo.focus()
        return
      }
      const primero = lista[0]
      const ultimo = lista[lista.length - 1]
      const activo = document.activeElement
      if (!nodo.contains(activo)) {
        e.preventDefault()
        primero.focus()
      } else if (e.shiftKey && (activo === primero || activo === nodo)) {
        e.preventDefault()
        ultimo.focus()
      } else if (!e.shiftKey && activo === ultimo) {
        e.preventDefault()
        primero.focus()
      }
    }
    document.addEventListener('keydown', tecla)
    const desbordePrevio = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', tecla)
      pila.splice(pila.indexOf(id), 1)
      if (pila.length === 0) document.body.style.overflow = desbordePrevio
      previo?.focus()
    }
  }, [])

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-tinta/50 sm:items-center sm:p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) cerrar.current()
      }}
    >
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby={idTitulo}
        aria-describedby={subtitulo ? idSubtitulo : undefined}
        tabIndex={-1}
        className={`flex max-h-[92vh] w-full flex-col overflow-hidden rounded-t-xl bg-white shadow-2xl outline-none sm:rounded-xl ${ANCHOS[ancho]}`}
      >
        <header className="flex items-start justify-between gap-3 border-b border-linea px-5 py-3">
          <div className="min-w-0">
            <h2 id={idTitulo} className="text-lg leading-tight">{titulo}</h2>
            {subtitulo && <p id={idSubtitulo} className="mt-0.5 text-sm text-suave">{subtitulo}</p>}
          </div>
          <button type="button" className="btn-icono -mr-2 border-transparent" aria-label="Cerrar" onClick={() => cerrar.current()}>
            <Icono nombre="cerrar" />
          </button>
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">{children}</div>
        {pie && <footer className="flex flex-wrap items-center justify-end gap-2 border-t border-linea bg-papel/60 px-5 py-3">{pie}</footer>}
      </div>
    </div>,
    document.body,
  )
}

/** Pide confirmación antes de una acción con efecto (enviar a Make, cambiar la versión activa…). */
export function Confirmar({
  abierto, titulo, textoConfirmar, ocupado = false, error, alConfirmar, alCerrar, children,
}: {
  abierto: boolean
  titulo: string
  textoConfirmar: string
  ocupado?: boolean
  error?: string
  alConfirmar: () => void
  alCerrar: () => void
  children: ReactNode
}) {
  return (
    <Modal
      abierto={abierto}
      titulo={titulo}
      ancho="sm"
      alCerrar={() => !ocupado && alCerrar()}
      pie={
        <>
          <button type="button" data-autofocus className="btn-secundario btn-compacto" onClick={alCerrar} disabled={ocupado}>Cancelar</button>
          <button type="button" className="btn-primario btn-compacto" onClick={alConfirmar} disabled={ocupado}>{ocupado ? 'Procesando…' : textoConfirmar}</button>
        </>
      }
    >
      <div className="space-y-3 text-sm">
        {children}
        {error && <Aviso tipo="error">{error}</Aviso>}
      </div>
    </Modal>
  )
}

// ——— Notificaciones ——————————————————————————————————————————————————————————

export type Notificacion = { tipo: 'ok' | 'error' | 'info'; texto: string }

const ContextoNotificaciones = createContext<(n: Notificacion) => void>(() => {})

/** Muestra un aviso breve en la esquina (resultado de importar, enviar a Make, guardar…). */
export const useNotificar = () => useContext(ContextoNotificaciones)

let ultimaNotificacion = 0
const PUNTO: Record<Notificacion['tipo'], string> = { ok: 'bg-ok', error: 'bg-peligro', info: 'bg-asesor' }

export function ProveedorNotificaciones({ children }: { children: ReactNode }) {
  const [lista, setLista] = useState<(Notificacion & { id: number })[]>([])
  const quitar = useCallback((id: number) => setLista((l) => l.filter((x) => x.id !== id)), [])
  const notificar = useCallback(
    (n: Notificacion) => {
      const id = ++ultimaNotificacion
      setLista((l) => [...l.slice(-2), { ...n, id }])
      setTimeout(() => quitar(id), n.tipo === 'error' ? 10000 : 6000)
    },
    [quitar],
  )
  return (
    <ContextoNotificaciones.Provider value={notificar}>
      {children}
      <div role="status" aria-live="polite" className="pointer-events-none fixed right-4 bottom-4 z-[60] flex w-[min(24rem,calc(100vw-2rem))] flex-col gap-2">
        {lista.map((n) => (
          <div key={n.id} className="pointer-events-auto flex items-start gap-3 rounded-lg border border-linea bg-white p-3 text-sm shadow-lg">
            <span aria-hidden="true" className={`mt-1.5 size-2 shrink-0 rounded-full ${PUNTO[n.tipo]}`} />
            <p className="flex-1">
              <span className="sr-only">{n.tipo === 'error' ? 'Error: ' : ''}</span>
              {n.texto}
            </p>
            <button type="button" className="-m-1 p-1 text-suave hover:text-tinta" aria-label="Cerrar aviso" onClick={() => quitar(n.id)}>
              <Icono nombre="cerrar" />
            </button>
          </div>
        ))}
      </div>
    </ContextoNotificaciones.Provider>
  )
}

// ——— Estructura de las vistas —————————————————————————————————————————————————

/** Subsección activa de una pestaña, guardada en la URL (?vista=) para que sobreviva a una recarga. */
export function useVista<T extends string>(opciones: readonly T[]): [T, (v: T) => void] {
  const [parametros, setParametros] = useSearchParams()
  const actual = parametros.get('vista') as T | null
  const vista = actual && opciones.includes(actual) ? actual : opciones[0]
  const cambiar = (v: T) =>
    setParametros((p) => {
      const n = new URLSearchParams(p)
      n.set('vista', v)
      return n
    }, { replace: true })
  return [vista, cambiar]
}

/** Control segmentado: subsecciones de una pestaña o filtros de una tabla. */
export function Segmentos<T extends string>({ opciones, valor, alCambiar, etiqueta }: {
  opciones: readonly { id: T; texto: ReactNode }[]
  valor: T
  alCambiar: (v: T) => void
  etiqueta: string
}) {
  return (
    <div role="group" aria-label={etiqueta} className="inline-flex max-w-full overflow-x-auto rounded-lg border border-linea bg-white p-0.5">
      {opciones.map((o) => (
        <button
          key={o.id}
          type="button"
          aria-pressed={valor === o.id}
          onClick={() => alCambiar(o.id)}
          className={`min-h-8 shrink-0 rounded-md px-3 text-sm font-semibold whitespace-nowrap transition-colors ${valor === o.id ? 'bg-grafito text-white' : 'text-suave hover:bg-papel hover:text-tinta'}`}
        >
          {o.texto}
        </button>
      ))}
    </div>
  )
}

/** Barra de herramientas de una vista: navegación a la izquierda, acciones a la derecha. */
export function BarraVista({ children, acciones }: { children?: ReactNode; acciones?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div className="flex min-w-0 flex-wrap items-center gap-2">{children}</div>
      {acciones && <div className="flex flex-wrap items-center gap-2">{acciones}</div>}
    </div>
  )
}

/** Tarjeta de trabajo con encabezado compacto. */
export function Panel({ titulo, detalle, acciones, relleno = true, className = '', children }: {
  titulo?: ReactNode
  detalle?: ReactNode
  acciones?: ReactNode
  relleno?: boolean
  className?: string
  children: ReactNode
}) {
  return (
    <section className={`tarjeta flex min-w-0 flex-col overflow-hidden ${className}`}>
      {(titulo || acciones) && (
        <header className="flex flex-wrap items-center justify-between gap-2 border-b border-linea px-4 py-2.5">
          <div className="min-w-0">
            {titulo && <h2 className="text-sm font-semibold tracking-normal">{titulo}</h2>}
            {detalle && <p className="text-xs text-suave">{detalle}</p>}
          </div>
          {acciones && <div className="flex flex-wrap items-center gap-2">{acciones}</div>}
        </header>
      )}
      <div className={`min-w-0 flex-1 ${relleno ? 'p-4' : ''}`}>{children}</div>
    </section>
  )
}

/** Fila de indicadores: celdas unidas en una sola tarjeta. Usa 2, 4 u 8 celdas para que no queden huecos. */
export function FilaKpis({ children, columnas = 4 }: { children: ReactNode; columnas?: 2 | 3 | 4 }) {
  const cols = { 2: 'sm:grid-cols-2', 3: 'sm:grid-cols-3', 4: 'lg:grid-cols-4' }[columnas]
  return <div className={`grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-linea bg-linea ${cols}`}>{children}</div>
}

export function Kpi({ titulo, valor, detalle, tono, extra }: { titulo: string; valor: ReactNode; detalle?: ReactNode; tono?: Tono; extra?: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-2 bg-white px-4 py-3">
      <div className="min-w-0">
        <p className="text-xs font-semibold text-suave">{titulo}</p>
        <p className={`mt-0.5 text-lg font-semibold tabular-nums ${(tono && TEXTO_TONO[tono]) ?? ''}`}>{valor}</p>
        {detalle && <div className="text-xs text-suave">{detalle}</div>}
      </div>
      {extra}
    </div>
  )
}

export function Buscador({ valor, alCambiar, etiqueta, placeholder }: { valor: string; alCambiar: (v: string) => void; etiqueta: string; placeholder?: string }) {
  return (
    <label className="relative block w-full sm:w-60">
      <span className="sr-only">{etiqueta}</span>
      <span className="pointer-events-none absolute inset-y-0 left-2.5 flex items-center text-suave"><Icono nombre="buscar" /></span>
      <input type="search" className="campo min-h-9 py-1.5 pl-8 sm:text-sm" value={valor} placeholder={placeholder ?? etiqueta} onChange={(e) => alCambiar(e.target.value)} />
    </label>
  )
}

/** Selector compacto para barras de herramientas. */
export const selectorCompacto = 'campo min-h-9 w-auto py-1.5 sm:text-sm'

/** Comparación sin tildes ni mayúsculas, para los buscadores. */
export const contiene = (texto: string, busqueda: string) => {
  const n = (t: string) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
  return n(texto).includes(n(busqueda.trim()))
}

/** Tabla densa con encabezado gris y desplazamiento horizontal en pantallas pequeñas. */
export function Tabla({ columnas, children, minimo = '40rem' }: { columnas: { texto: string; derecha?: boolean }[]; children: ReactNode; minimo?: string }) {
  return (
    <div className="relative overflow-x-auto">
      <table className="w-full text-sm" style={{ minWidth: minimo }}>
        <thead>
          <tr className="border-b border-linea bg-papel/70 text-left text-xs text-suave uppercase">
            {columnas.map((c) => (
              <th key={c.texto} scope="col" className={`px-3 py-2 font-semibold tracking-wide ${c.derecha ? 'text-right' : ''}`}>{c.texto}</th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  )
}

export const celda = 'px-3 py-2 align-middle'
export const celdaNum = 'px-3 py-2 text-right align-middle tabular-nums'

/** Fila que abre un detalle. El botón de la primera celda la hace usable con teclado. */
export function Fila({ alAbrir, children }: { alAbrir?: () => void; children: ReactNode }) {
  return (
    <tr onClick={alAbrir} className={`border-b border-linea last:border-0 ${alAbrir ? 'cursor-pointer hover:bg-papel/70' : ''}`}>
      {children}
    </tr>
  )
}

export function BotonFila({ alAbrir, children, etiqueta }: { alAbrir: () => void; children: ReactNode; etiqueta?: string }) {
  return (
    <button
      type="button"
      aria-label={etiqueta}
      className="text-left font-semibold text-tinta underline-offset-2 hover:underline"
      onClick={(e) => {
        e.stopPropagation()
        alAbrir()
      }}
    >
      {children}
    </button>
  )
}

/** Lista de pares etiqueta–valor para los detalles. */
export function ListaDatos({ filas, columnas = 2 }: { filas: [ReactNode, ReactNode][]; columnas?: 1 | 2 }) {
  return (
    <dl className={`grid gap-x-6 text-sm ${columnas === 2 ? 'sm:grid-cols-2' : ''}`}>
      {filas.map(([k, v], i) => (
        <div key={i} className="flex items-baseline justify-between gap-3 border-b border-linea/70 py-1.5">
          <dt className="text-suave">{k}</dt>
          <dd className="text-right font-semibold tabular-nums">{v}</dd>
        </div>
      ))}
    </dl>
  )
}

export function Vacio({ children }: { children: ReactNode }) {
  return <p className="px-4 py-8 text-center text-sm text-suave">{children}</p>
}

export function Aviso({ tipo, children }: { tipo: 'error' | 'ok' | 'info'; children: ReactNode }) {
  const clase = tipo === 'error' ? 'bg-peligro-fondo text-peligro' : tipo === 'ok' ? 'bg-ok-fondo text-ok' : 'bg-aviso-fondo text-aviso'
  return <p role={tipo === 'error' ? 'alert' : 'status'} className={`rounded-md p-3 text-sm ${clase}`}>{children}</p>
}

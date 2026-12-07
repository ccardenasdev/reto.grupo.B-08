import { useId, useState, type InputHTMLAttributes, type ReactNode } from 'react'
import { requisitosClave } from '../lib/auth'
import { Icono } from '../pages/panel/negocio/comun'

type PropsBase = {
  etiqueta: ReactNode
  error?: string
  ayuda?: ReactNode
  opcional?: boolean
  /** Contenido a la derecha de la etiqueta (por ejemplo, "¿Olvidaste tu contraseña?"). */
  extra?: ReactNode
}

type PropsCampo = PropsBase & Omit<InputHTMLAttributes<HTMLInputElement>, 'className'>

function useIds(idDado: string | undefined, ayuda: ReactNode, error: string | undefined) {
  const auto = useId()
  const id = idDado ?? auto
  const descripcion = [ayuda ? `${id}-ayuda` : '', error ? `${id}-error` : ''].filter(Boolean).join(' ') || undefined
  return { id, descripcion }
}

function Encabezado({ id, etiqueta, opcional, extra }: { id: string } & Pick<PropsBase, 'etiqueta' | 'opcional' | 'extra'>) {
  return (
    <div className="mb-1 flex items-baseline justify-between gap-3">
      <label className="text-sm font-semibold" htmlFor={id}>
        {etiqueta}
        {opcional && <span className="font-normal text-suave"> (opcional)</span>}
      </label>
      {extra}
    </div>
  )
}

function Pie({ id, ayuda, error }: { id: string; ayuda?: ReactNode; error?: string }) {
  return (
    <>
      {ayuda && <p id={`${id}-ayuda`} className="mt-1 text-xs text-suave">{ayuda}</p>}
      {error && <p id={`${id}-error`} className="error-campo">{error}</p>}
    </>
  )
}

/** Campo de texto con etiqueta, ayuda y error enlazados para lectores de pantalla. */
export function Campo({ etiqueta, error, ayuda, opcional, extra, id: idDado, ...input }: PropsCampo) {
  const { id, descripcion } = useIds(idDado, ayuda, error)
  return (
    <div>
      <Encabezado id={id} etiqueta={etiqueta} opcional={opcional} extra={extra} />
      <input
        id={id}
        className={`campo ${error ? 'border-peligro' : ''} ${input.readOnly ? 'bg-papel text-suave' : ''}`}
        aria-invalid={error ? true : undefined}
        aria-describedby={descripcion}
        {...input}
      />
      <Pie id={id} ayuda={ayuda} error={error} />
    </div>
  )
}

/**
 * Contraseña con botón para mostrarla mientras se escribe. Con `requisitos`, muestra en vivo
 * qué reglas cumple la contraseña nueva.
 */
export function CampoClave({
  etiqueta, error, ayuda, extra, requisitos = false, id: idDado, ...input
}: PropsCampo & { requisitos?: boolean }) {
  const [visible, setVisible] = useState(false)
  const { id, descripcion } = useIds(idDado, ayuda || requisitos ? true : undefined, error)
  const valor = String(input.value ?? '')
  return (
    <div>
      <Encabezado id={id} etiqueta={etiqueta} extra={extra} />
      <div className="relative">
        <input
          id={id}
          type={visible ? 'text' : 'password'}
          className={`campo pr-12 ${error ? 'border-peligro' : ''}`}
          aria-invalid={error ? true : undefined}
          aria-describedby={descripcion}
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          {...input}
        />
        <button
          type="button"
          className="absolute inset-y-0 right-0 flex w-11 items-center justify-center rounded-r-md text-suave hover:text-tinta"
          aria-label={visible ? 'Ocultar contraseña' : 'Mostrar contraseña'}
          aria-pressed={visible}
          aria-controls={id}
          title={visible ? 'Ocultar contraseña' : 'Mostrar contraseña'}
          onClick={() => setVisible((v) => !v)}
        >
          <Icono nombre={visible ? 'ojoTachado' : 'ojo'} className="size-5" />
        </button>
      </div>
      {requisitos ? (
        <div id={`${id}-ayuda`}>
          <RequisitosClave clave={valor} />
          {ayuda && <p className="mt-1 text-xs text-suave">{ayuda}</p>}
        </div>
      ) : (
        ayuda && <p id={`${id}-ayuda`} className="mt-1 text-xs text-suave">{ayuda}</p>
      )}
      {error && <p id={`${id}-error`} className="error-campo">{error}</p>}
    </div>
  )
}

export function RequisitosClave({ clave }: { clave: string }) {
  const lista = requisitosClave(clave)
  const cumplidos = lista.filter((r) => r.cumple).length
  const tono = cumplidos === lista.length ? 'bg-ok' : cumplidos >= 2 ? 'bg-aviso' : 'bg-peligro'
  return (
    <div className="mt-2">
      <div className="flex gap-1" aria-hidden="true">
        {lista.map((r, i) => (
          <span key={r.id} className={`h-1 flex-1 rounded-full ${clave && i < cumplidos ? tono : 'bg-linea'}`} />
        ))}
      </div>
      <ul className="mt-2 grid gap-x-4 gap-y-1 text-xs sm:grid-cols-2" aria-label="Requisitos de la contraseña">
        {lista.map((r) => (
          <li key={r.id} className={`flex items-center gap-1.5 ${r.cumple ? 'text-ok' : 'text-suave'}`}>
            <Icono nombre={r.cumple ? 'check' : 'circulo'} className="size-3.5 shrink-0" />
            <span>
              {r.texto}
              <span className="sr-only">{r.cumple ? ': cumplido' : ': pendiente'}</span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  )
}

/** Código de 6 dígitos de la app de autenticación. */
export function CampoCodigo({ valor, alCambiar, error, etiqueta = 'Código de 6 dígitos', id, autoFocus }: {
  valor: string
  alCambiar: (v: string) => void
  error?: string
  etiqueta?: string
  id?: string
  autoFocus?: boolean
}) {
  return (
    <Campo
      id={id}
      etiqueta={etiqueta}
      error={error}
      inputMode="numeric"
      autoComplete="one-time-code"
      pattern="[0-9]{6}"
      maxLength={6}
      autoFocus={autoFocus}
      placeholder="000000"
      style={{ letterSpacing: '0.4em' }}
      value={valor}
      onChange={(e) => alCambiar(e.target.value.replace(/\D/g, '').slice(0, 6))}
    />
  )
}

/** Mensaje de resultado dentro de un formulario. */
export function Mensaje({ tipo, children }: { tipo: 'error' | 'ok' | 'info'; children: ReactNode }) {
  const clase = tipo === 'error' ? 'bg-peligro-fondo text-peligro' : tipo === 'ok' ? 'bg-ok-fondo text-ok' : 'bg-asesor-fondo text-asesor'
  const icono = tipo === 'error' ? 'alerta' : tipo === 'ok' ? 'check' : 'correo'
  return (
    <div role={tipo === 'error' ? 'alert' : 'status'} className={`flex gap-2.5 rounded-md p-3 text-sm ${clase}`}>
      <Icono nombre={icono} className="mt-0.5 size-4 shrink-0" />
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  )
}

/** Lleva el foco al primer campo con error (por id), para teclado y lectores de pantalla. */
export function enfocarPrimerError(orden: string[], errores: Record<string, string>) {
  const primero = orden.find((k) => errores[k])
  if (primero) document.getElementById(primero)?.focus()
}

import type { EmailOtpType } from '@supabase/supabase-js'
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { CampoClave, CampoCodigo, Mensaje, enfocarPrimerError } from '../../components/formulario'
import { errorClaveNueva, errorConfirmacion, mensajeAuth, normalizarClave } from '../../lib/auth'
import { useCuenta } from '../../lib/cuenta'
import { supabase } from '../../lib/supabase'
import { Icono, type NombreIcono } from '../panel/negocio/comun'

// Destino de los enlaces de los correos: confirmar la cuenta, crear una contraseña nueva o
// confirmar un cambio de correo. El enlace trae token_hash y type (ver supabase/templates).
const TIPOS = ['email', 'signup', 'recovery', 'email_change'] as const
type Tipo = (typeof TIPOS)[number]

type Estado =
  | { fase: 'verificando' }
  | { fase: 'confirmado' }
  | { fase: 'nueva-clave' }
  | { fase: 'clave-lista' }
  | { fase: 'correo-cambiado' }
  | { fase: 'falta-otro' }
  | { fase: 'error'; mensaje: string; tipo: Tipo | null }

const esTipo = (t: string | null): t is Tipo => TIPOS.includes(t as Tipo)

export default function Verificar() {
  const [params] = useSearchParams()
  const navegar = useNavigate()
  const { session, cargando, enRecuperacion, terminarRecuperacion } = useCuenta()
  const [estado, setEstado] = useState<Estado>({ fase: 'verificando' })
  const iniciado = useRef(false)
  const sinToken = useRef(false)

  useEffect(() => {
    if (iniciado.current) return
    iniciado.current = true
    const token = params.get('token_hash')
    const tipo = params.get('type')
    if (!token || !esTipo(tipo)) {
      sinToken.current = true
      const hash = new URLSearchParams(window.location.hash.slice(1))
      if (hash.get('error_code')) {
        setEstado({ fase: 'error', mensaje: mensajeAuth({ code: hash.get('error_code') ?? '' }), tipo: null })
      }
      return
    }
    // El token es de un solo uso: se quita de la barra de direcciones y del historial.
    navegar('/cuenta/verificar', { replace: true })
    void supabase.auth.verifyOtp({ token_hash: token, type: tipo as EmailOtpType }).then(({ data, error }) => {
      if (error) return setEstado({ fase: 'error', mensaje: mensajeAuth(error), tipo })
      if (tipo === 'recovery') return setEstado({ fase: 'nueva-clave' })
      // Con el doble aviso de Supabase, el primer enlace del cambio de correo no abre sesión.
      if (tipo === 'email_change') return setEstado({ fase: data.session ? 'correo-cambiado' : 'falta-otro' })
      setEstado({ fase: 'confirmado' })
    })
  }, [params, navegar])

  // Enlaces con la plantilla de Supabase por defecto: la sesión llega en el fragmento (#) de la URL.
  useEffect(() => {
    if (!sinToken.current || estado.fase !== 'verificando' || cargando) return
    if (enRecuperacion) setEstado({ fase: 'nueva-clave' })
    else if (session) setEstado({ fase: 'confirmado' })
    else setEstado({ fase: 'error', mensaje: 'El enlace está incompleto. Ábrelo de nuevo desde el correo o pide uno nuevo.', tipo: null })
  }, [estado.fase, cargando, enRecuperacion, session])

  if (estado.fase === 'verificando') {
    return (
      <Tarjeta icono="correo" tono="info" titulo="Verificando el enlace…">
        <p className="text-sm text-suave">Un momento, por favor.</p>
      </Tarjeta>
    )
  }
  if (estado.fase === 'confirmado') {
    return (
      <Tarjeta icono="check" tono="ok" titulo="¡Tu cuenta está activa!">
        <p className="text-sm text-suave">Confirmamos tu correo. Ya puedes comprar con los beneficios de tu cuenta.</p>
        <Link to="/cuenta" className="btn-primario w-full">Ir a mi cuenta</Link>
        <Link to="/" className="btn-secundario w-full">Ver el catálogo</Link>
      </Tarjeta>
    )
  }
  if (estado.fase === 'nueva-clave') {
    return (
      <NuevaClave
        alTerminar={() => {
          terminarRecuperacion()
          setEstado({ fase: 'clave-lista' })
        }}
      />
    )
  }
  if (estado.fase === 'clave-lista') {
    return (
      <Tarjeta icono="check" tono="ok" titulo="Contraseña actualizada">
        <p className="text-sm text-suave">
          Ya puedes ingresar con tu contraseña nueva. Por seguridad, cerramos tu sesión en los demás equipos.
        </p>
        <Link to="/cuenta" className="btn-primario w-full">Ir a mi cuenta</Link>
      </Tarjeta>
    )
  }
  if (estado.fase === 'correo-cambiado') {
    return (
      <Tarjeta icono="check" tono="ok" titulo="Correo actualizado">
        <p className="text-sm text-suave">Desde ahora ingresas y recibes los avisos con tu correo nuevo.</p>
        <Link to="/cuenta?seccion=seguridad" className="btn-primario w-full">Ir a mi cuenta</Link>
      </Tarjeta>
    )
  }
  if (estado.fase === 'falta-otro') {
    return (
      <Tarjeta icono="correo" tono="info" titulo="Falta un paso">
        <p className="text-sm text-suave">
          Confirmamos este correo. Abre también el enlace que enviamos a tu otro correo para terminar el cambio.
        </p>
        <Link to="/cuenta" className="btn-secundario w-full">Ir a mi cuenta</Link>
      </Tarjeta>
    )
  }
  return (
    <Tarjeta icono="alerta" tono="error" titulo="No pudimos usar este enlace">
      <Mensaje tipo="error">{estado.mensaje}</Mensaje>
      <p className="text-sm text-suave">Los enlaces sirven una sola vez y vencen en una hora. Puedes pedir uno nuevo:</p>
      {estado.tipo === 'recovery' || estado.tipo === null ? (
        <Link to="/cuenta?vista=recuperar" className="btn-primario w-full">Pedir otro enlace de contraseña</Link>
      ) : null}
      {estado.tipo !== 'recovery' && (
        <Link to="/cuenta" className="btn-secundario w-full">Ingresar o reenviar la confirmación</Link>
      )}
    </Tarjeta>
  )
}

const TONOS = {
  ok: 'bg-ok-fondo text-ok',
  info: 'bg-asesor-fondo text-asesor',
  error: 'bg-peligro-fondo text-peligro',
}

function Tarjeta({ icono, tono, titulo, children }: { icono: NombreIcono; tono: keyof typeof TONOS; titulo: string; children: ReactNode }) {
  return (
    <div className="contenedor max-w-md">
      <div className="tarjeta space-y-4 p-6 sm:p-8" role={tono === 'error' ? undefined : 'status'}>
        <span className={`flex size-12 items-center justify-center rounded-full ${TONOS[tono]}`}>
          <Icono nombre={icono} className="size-6" />
        </span>
        <h1 className="text-2xl">{titulo}</h1>
        {children}
      </div>
    </div>
  )
}

function NuevaClave({ alTerminar }: { alTerminar: () => void }) {
  const [clave, setClave] = useState('')
  const [confirmacion, setConfirmacion] = useState('')
  const [codigo, setCodigo] = useState('')
  const [necesitaCodigo, setNecesitaCodigo] = useState(false)
  const [intentado, setIntentado] = useState(false)
  const [error, setError] = useState('')
  const [enviando, setEnviando] = useState(false)

  useEffect(() => {
    // Con MFA activo, el enlace del correo no basta: también hace falta el código de la app.
    void supabase.auth.mfa.getAuthenticatorAssuranceLevel().then(({ data }) => {
      setNecesitaCodigo(data?.currentLevel === 'aal1' && data?.nextLevel === 'aal2')
    })
  }, [])

  const errores: Record<string, string> = {
    'nc-clave': errorClaveNueva(clave),
    'nc-confirmar': errorConfirmacion(clave, confirmacion),
    'nc-codigo': necesitaCodigo && codigo.length !== 6 ? 'Escribe los 6 dígitos que muestra tu app.' : '',
  }
  const ver = (k: string) => (intentado ? errores[k] : '')

  const guardar = async (e: FormEvent) => {
    e.preventDefault()
    setIntentado(true)
    setError('')
    if (Object.values(errores).some(Boolean)) return enfocarPrimerError(['nc-clave', 'nc-confirmar', 'nc-codigo'], errores)
    setEnviando(true)
    if (necesitaCodigo) {
      const f = await supabase.auth.mfa.listFactors()
      const factor = f.data?.totp.find((x) => x.status === 'verified')
      const v = factor
        ? await supabase.auth.mfa.challengeAndVerify({ factorId: factor.id, code: codigo })
        : { error: { code: 'mfa_factor_not_found' } }
      if (v.error) {
        setEnviando(false)
        setCodigo('')
        return setError(mensajeAuth({ ...v.error, code: v.error.code ?? 'mfa_verification_failed' }))
      }
      setNecesitaCodigo(false)
    }
    const r = await supabase.auth.updateUser({ password: normalizarClave(clave) })
    if (r.error) {
      setEnviando(false)
      return setError(mensajeAuth(r.error))
    }
    // La contraseña anterior pudo estar expuesta: se cierran las demás sesiones.
    await supabase.auth.signOut({ scope: 'others' })
    setEnviando(false)
    alTerminar()
  }

  return (
    <div className="contenedor max-w-md">
      <form className="tarjeta space-y-4 p-6 sm:p-8" onSubmit={guardar} noValidate>
        <span className="flex size-12 items-center justify-center rounded-full bg-asesor-fondo text-asesor">
          <Icono nombre="candado" className="size-6" />
        </span>
        <header>
          <h1 className="text-2xl">Crea tu contraseña nueva</h1>
          <p className="mt-1 text-sm text-suave">Elige una que no uses en otros sitios.</p>
        </header>
        <CampoClave
          id="nc-clave"
          etiqueta="Contraseña nueva"
          autoComplete="new-password"
          maxLength={128}
          requisitos
          autoFocus
          value={clave}
          error={ver('nc-clave')}
          onChange={(e) => setClave(e.target.value)}
        />
        <CampoClave
          id="nc-confirmar"
          etiqueta="Confirma la contraseña nueva"
          autoComplete="new-password"
          maxLength={128}
          value={confirmacion}
          error={ver('nc-confirmar')}
          ayuda={confirmacion && !errores['nc-confirmar'] ? '✓ Las contraseñas coinciden.' : undefined}
          onChange={(e) => setConfirmacion(e.target.value)}
        />
        {necesitaCodigo && (
          <div className="rounded-md bg-papel p-3">
            <CampoCodigo id="nc-codigo" etiqueta="Código de tu app de autenticación" valor={codigo} alCambiar={setCodigo} error={ver('nc-codigo')} />
          </div>
        )}
        {error && <Mensaje tipo="error">{error}</Mensaje>}
        <button className="btn-primario w-full" disabled={enviando}>{enviando ? 'Guardando…' : 'Guardar contraseña'}</button>
      </form>
    </div>
  )
}

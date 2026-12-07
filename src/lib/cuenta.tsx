import type { Session } from '@supabase/supabase-js'
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { VERSION_AVISO } from '../../supabase/functions/_shared/validacion'
import { supabase } from './supabase'

export type Perfil = {
  nombre: string
  telefono: string
  tipo: 'taller' | 'particular'
  bienvenida_usada: boolean
  autoriza_marketing?: boolean
  autoriza_datos_at?: string
  version_aviso?: string
  creado_at?: string
}

/** Datos del formulario de registro que esperan en la cuenta de Auth hasta confirmar el correo. */
export type RegistroPendiente = {
  nombre: string
  telefono: string
  tipo: 'taller' | 'particular'
  autoriza_marketing: boolean
  version_aviso: string
}

type Contexto = {
  session: Session | null
  perfil: Perfil | null
  cargando: boolean
  /** La cuenta tiene verificación en dos pasos y falta el código de esta sesión. */
  mfaPendiente: boolean
  /** Se entró con un enlace de recuperación: falta crear la contraseña nueva. */
  enRecuperacion: boolean
  terminarRecuperacion: () => void
  refrescar: () => void
}

const CuentaContexto = createContext<Contexto | null>(null)

function registroValido(r: unknown): r is RegistroPendiente {
  if (!r || typeof r !== 'object') return false
  const x = r as Record<string, unknown>
  return typeof x.nombre === 'string' && typeof x.telefono === 'string' && (x.tipo === 'taller' || x.tipo === 'particular')
}

export function CuentaProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [perfil, setPerfil] = useState<Perfil | null>(null)
  const [cargando, setCargando] = useState(true)
  const [mfaPendiente, setMfaPendiente] = useState(false)
  const [enRecuperacion, setEnRecuperacion] = useState(false)
  const [version, setVersion] = useState(0)
  const refrescar = useCallback(() => setVersion((v) => v + 1), [])
  const terminarRecuperacion = useCallback(() => setEnRecuperacion(false), [])

  useEffect(() => {
    // Las llamadas a Supabase no se hacen dentro del callback para evitar bloqueos internos.
    const { data } = supabase.auth.onAuthStateChange((evento) => {
      if (evento === 'PASSWORD_RECOVERY') setEnRecuperacion(true)
      if (evento === 'SIGNED_OUT') setEnRecuperacion(false)
      if (evento !== 'TOKEN_REFRESHED') setTimeout(refrescar, 0)
    })
    return () => data.subscription.unsubscribe()
  }, [refrescar])

  useEffect(() => {
    let activo = true
    ;(async () => {
      const { data } = await supabase.auth.getSession()
      if (!activo) return
      setSession(data.session)
      if (!data.session) {
        setPerfil(null)
        setMfaPendiente(false)
        setCargando(false)
        return
      }
      // Con MFA activo, la contraseña sola no abre la cuenta: primero va el código.
      const nivel = await supabase.auth.mfa.getAuthenticatorAssuranceLevel()
      if (!activo) return
      const pendiente = nivel.data?.currentLevel === 'aal1' && nivel.data?.nextLevel === 'aal2'
      setMfaPendiente(pendiente)
      if (pendiente) {
        setPerfil(null)
        setCargando(false)
        return
      }
      let r = await supabase.rpc('cliente_perfil')
      // Primer ingreso tras confirmar el correo: el perfil se crea con lo que llenó al registrarse.
      // Si el aviso de privacidad cambió entre el registro y la confirmación, no se usa:
      // la página pide completar los datos y autorizar de nuevo.
      const registro = data.session.user.user_metadata?.registro
      if (!r.error && !r.data && registroValido(registro) && registro.version_aviso === VERSION_AVISO) {
        const creado = await supabase.rpc('cliente_registrar', { p: { ...registro, autoriza_datos: true } })
        if (!creado.error) {
          r = await supabase.rpc('cliente_perfil')
          // Los datos ya están en la tabla de clientes: no se dejan copiados en la cuenta de Auth.
          void supabase.auth.updateUser({ data: { registro: null } })
        }
      }
      if (!activo) return
      setPerfil((r.data ?? null) as Perfil | null)
      setCargando(false)
    })()
    return () => {
      activo = false
    }
  }, [version])

  const valor = useMemo(
    () => ({ session, perfil, cargando, mfaPendiente, enRecuperacion, terminarRecuperacion, refrescar }),
    [session, perfil, cargando, mfaPendiente, enRecuperacion, terminarRecuperacion, refrescar],
  )
  return <CuentaContexto.Provider value={valor}>{children}</CuentaContexto.Provider>
}

export function useCuenta() {
  const c = useContext(CuentaContexto)
  if (!c) throw new Error('useCuenta requiere CuentaProvider')
  return c
}

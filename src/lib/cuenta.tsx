import type { Session } from '@supabase/supabase-js'
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { supabase } from './supabase'

export type Perfil = { nombre: string; telefono: string; tipo: 'taller' | 'particular'; bienvenida_usada: boolean }
type Contexto = { session: Session | null; perfil: Perfil | null; cargando: boolean; refrescar: () => void }

const CuentaContexto = createContext<Contexto | null>(null)

export function CuentaProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [perfil, setPerfil] = useState<Perfil | null>(null)
  const [cargando, setCargando] = useState(true)
  const [version, setVersion] = useState(0)
  const refrescar = useCallback(() => setVersion((v) => v + 1), [])

  useEffect(() => {
    // Las llamadas a Supabase no se hacen dentro del callback para evitar bloqueos internos.
    const { data } = supabase.auth.onAuthStateChange((evento) => {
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
        setCargando(false)
        return
      }
      const r = await supabase.rpc('cliente_perfil')
      if (!activo) return
      setPerfil((r.data ?? null) as Perfil | null)
      setCargando(false)
    })()
    return () => {
      activo = false
    }
  }, [version])

  const valor = useMemo(() => ({ session, perfil, cargando, refrescar }), [session, perfil, cargando, refrescar])
  return <CuentaContexto.Provider value={valor}>{children}</CuentaContexto.Provider>
}

export function useCuenta() {
  const c = useContext(CuentaContexto)
  if (!c) throw new Error('useCuenta requiere CuentaProvider')
  return c
}

import type { Session } from '@supabase/supabase-js'
import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../../lib/supabase'

export type Rol = 'asesor' | 'bodega' | 'coordinadora' | 'gerencia' | 'dueno'
export type EstadoSesion =
  | { fase: 'cargando' }
  | { fase: 'sin_sesion' }
  | { fase: 'mfa' }
  | { fase: 'sin_rol' }
  | { fase: 'lista'; session: Session; rol: Rol; nombre: string }

export function useSesion() {
  const [estado, setEstado] = useState<EstadoSesion>({ fase: 'cargando' })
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
      if (!data.session) {
        if (activo) setEstado({ fase: 'sin_sesion' })
        return
      }
      // El rol va primero: a un cliente nunca se le ofrece configurar MFA del panel.
      const perfil = await supabase
        .from('user_roles')
        .select('rol,nombre_visible,activo')
        .eq('user_id', data.session.user.id)
        .maybeSingle()
      if (!activo) return
      if (!perfil.data?.activo) {
        setEstado({ fase: 'sin_rol' })
        return
      }
      const nivel = await supabase.auth.mfa.getAuthenticatorAssuranceLevel()
      if (!activo) return
      if (nivel.data?.currentLevel !== 'aal2') {
        setEstado({ fase: 'mfa' })
        return
      }
      setEstado({ fase: 'lista', session: data.session, rol: perfil.data.rol as Rol, nombre: perfil.data.nombre_visible })
    })()
    return () => {
      activo = false
    }
  }, [version])

  return { estado, refrescar }
}

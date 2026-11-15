import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const clave = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined

export const supabaseConfigurado = Boolean(url && clave)
export const SUPABASE_URL = url ?? 'http://localhost:54321'
export const SUPABASE_CLAVE_PUBLICA = clave ?? 'sin-configurar'

export const supabase = createClient(SUPABASE_URL, SUPABASE_CLAVE_PUBLICA, {
  auth: { persistSession: true, autoRefreshToken: true },
})

import { createClient } from 'npm:@supabase/supabase-js@2.119.0'
import type { Dependencias } from './http.ts'

// La service_role solo existe en el entorno de las Edge Functions.
export function dependenciasDesdeEntorno(): Dependencias {
  const cliente = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
  return {
    rpc: (nombre, args) => cliente.rpc(nombre, args),
    obtenerUsuario: async (token) => {
      const { data, error } = await cliente.auth.getUser(token)
      return error ? null : (data.user?.id ?? null)
    },
    salt: Deno.env.get('IP_HASH_SALT') ?? '',
    pasarela: {
      url: Deno.env.get('PASARELA_URL') ?? '',
      apiKey: Deno.env.get('PASARELA_API_KEY') ?? '',
    },
    origenes: (Deno.env.get('ALLOWED_ORIGINS') ?? '').split(',').map((o) => o.trim()).filter(Boolean),
  }
}

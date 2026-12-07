import { createClient } from 'npm:@supabase/supabase-js@2.119.0'
import { manejarMake } from '../_shared/negocio-make.ts'

const url = Deno.env.get('SUPABASE_URL')!
const anon = Deno.env.get('SUPABASE_ANON_KEY')!

// La service_role solo se usa para registrar la respuesta de Make.
const servicio = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false, autoRefreshToken: false },
})

Deno.serve((req: Request) =>
  manejarMake(req, {
    // Con el token del usuario: la base comprueba rol y MFA como en cualquier llamada del panel.
    rpcComoUsuario: (token, nombre, args) =>
      createClient(url, anon, {
        auth: { persistSession: false, autoRefreshToken: false },
        global: { headers: { Authorization: `Bearer ${token}` } },
      }).rpc(nombre, args),
    rpcServicio: (nombre, args) => servicio.rpc(nombre, args),
    webhookUrl: Deno.env.get('MAKE_WEBHOOK_URL') ?? '',
    origenes: (Deno.env.get('ALLOWED_ORIGINS') ?? '').split(',').map((o) => o.trim()).filter(Boolean),
  }),
)

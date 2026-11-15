// Crea un usuario interno. La contraseña se genera aquí, se muestra una sola vez y no se guarda.
// Uso: node scripts/crear-usuario.mjs correo@empresa.com asesor "Nombre visible"
import { createClient } from '@supabase/supabase-js'
import { randomBytes } from 'node:crypto'
import { config } from 'dotenv'
import { homedir } from 'node:os'
import { join } from 'node:path'

// El proyecto está en OneDrive: la clave secreta se guarda fuera para que no se sincronice.
config({ path: join(homedir(), '.carsystem', '.env.test.local') })

const [email, rol, nombre] = process.argv.slice(2)
const ROLES = ['dueno', 'asesor', 'bodega', 'coordinadora', 'gerencia']

if (!email || !ROLES.includes(rol) || !nombre) {
  console.error(`Uso: node scripts/crear-usuario.mjs <correo> <${ROLES.join('|')}> "<nombre visible>"`)
  process.exit(1)
}

const { SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY } = process.env
if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
  console.error('Faltan SUPABASE_URL o SUPABASE_SERVICE_ROLE_KEY en ~/.carsystem/.env.test.local')
  process.exit(1)
}

const admin = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
})

const password = randomBytes(18).toString('base64url')
const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true })
if (error) {
  console.error(error.message)
  process.exit(1)
}

const r = await admin.from('user_roles').insert({ user_id: data.user.id, rol, nombre_visible: nombre })
if (r.error) {
  await admin.auth.admin.deleteUser(data.user.id)
  console.error(r.error.message)
  process.exit(1)
}

console.log(`Usuario creado: ${email} (${rol})`)
console.log(`Contraseña (se muestra una sola vez): ${password}`)
console.log('En el primer ingreso deberá configurar MFA TOTP.')

import { dependenciasDesdeEntorno } from '../_shared/cliente.ts'
import { manejarPago } from '../_shared/pagar.ts'

const deps = dependenciasDesdeEntorno()
Deno.serve((req: Request) => manejarPago(req, deps))

import { dependenciasDesdeEntorno } from '../_shared/cliente.ts'
import { manejarSimularPago } from '../_shared/simular-pago.ts'

const deps = dependenciasDesdeEntorno()
Deno.serve((req: Request) => manejarSimularPago(req, deps))

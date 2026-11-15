import { dependenciasDesdeEntorno } from '../_shared/cliente.ts'
import { manejarSeguimiento } from '../_shared/consultar-seguimiento.ts'

const deps = dependenciasDesdeEntorno()
Deno.serve((req: Request) => manejarSeguimiento(req, deps))

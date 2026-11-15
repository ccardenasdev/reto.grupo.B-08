import { dependenciasDesdeEntorno } from '../_shared/cliente.ts'
import { manejarCrearSolicitud } from '../_shared/crear-solicitud.ts'

const deps = dependenciasDesdeEntorno()
Deno.serve((req: Request) => manejarCrearSolicitud(req, deps))

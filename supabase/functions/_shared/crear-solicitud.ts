import { cabecerasCors, hashIp, ipCliente, json, leerJson, tokenDe, type Dependencias } from './http.ts'
import { validarSolicitud } from './validacion.ts'

const MAX_POR_HORA = 10

function codigoSenuelo(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(6))
  return [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('').toUpperCase()
}

export async function manejarCrearSolicitud(req: Request, deps: Dependencias): Promise<Response> {
  const cors = cabecerasCors(req, deps.origenes)
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors })
  if (req.method !== 'POST') return json({ error: 'Método no permitido.' }, 405, cors)
  if (!deps.salt) return json({ error: 'Servicio no disponible.' }, 503, cors)

  const ipHash = await hashIp(ipCliente(req), deps.salt)
  const limite = await deps.rpc('consumir_limite', {
    p_clave: `crear:${ipHash}`,
    p_max: MAX_POR_HORA,
    p_ventana_seg: 3600,
  })
  if (limite.error) return json({ error: 'Servicio no disponible.' }, 503, cors)
  if (limite.data !== true) return json({ error: 'Demasiadas solicitudes. Intenta más tarde.' }, 429, cors)

  const cuerpo = await leerJson(req)
  if (cuerpo === undefined) return json({ error: 'Revisa los datos e inténtalo de nuevo.' }, 400, cors)

  // Campo trampa: al bot se le responde como si todo hubiera salido bien y no se guarda nada.
  const trampa = (cuerpo as Record<string, unknown>).sitio_web
  if (typeof trampa !== 'string' || trampa !== '') {
    return json({ codigo: codigoSenuelo(), total_cop: 0 }, 200, cors)
  }

  const resultado = validarSolicitud(cuerpo)
  if (!resultado.ok) return json({ error: 'Revisa los datos e inténtalo de nuevo.', campos: resultado.errores }, 400, cors)

  // La identidad sale del token verificado; un cliente_id en el cuerpo nunca se lee.
  const token = tokenDe(req)
  const cliente = token ? await deps.obtenerUsuario(token) : null

  const creada = await deps.rpc('crear_solicitud_publica', { p: resultado.datos, p_cliente: cliente })
  if (creada.error) return json({ error: 'Revisa los datos e inténtalo de nuevo.' }, 400, cors)

  const fila = creada.data as {
    codigo: string
    total_cop: number
    descuento_tipo: string | null
    descuento_pct: number
    metodo_pago: string
  }
  return json(
    {
      codigo: fila.codigo,
      total_cop: fila.total_cop,
      descuento_tipo: fila.descuento_tipo,
      descuento_pct: fila.descuento_pct,
      metodo_pago: fila.metodo_pago,
    },
    200,
    cors,
  )
}

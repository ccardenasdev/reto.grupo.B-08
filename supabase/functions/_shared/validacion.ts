// Reglas compartidas por el navegador y las Edge Functions.
// El servidor siempre vuelve a validar: la validación del cliente es solo comodidad.

export const VERSION_AVISO = 'v1-2026-11'

export const LIMITES = {
  nombreMin: 2,
  nombreMax: 100,
  vehiculoMin: 2,
  vehiculoMax: 120,
  itemsMax: 20,
  cantidadMax: 99,
  telefonoMaxEntrada: 24,
  codigoMin: 10,
  codigoMax: 32,
} as const

export type ItemSolicitud = { sku: string; cantidad: number }

export type SolicitudValida = {
  nombre: string
  telefono: string
  vehiculo: string
  tipo_cliente: 'taller' | 'particular'
  autoriza_datos: true
  autoriza_marketing: boolean
  version_aviso: string
  campana: string | null
  metodo_pago?: MetodoPago
  modo_mayorista: boolean
  items: ItemSolicitud[]
}

export type MetodoPago = 'contra_entrega' | 'pago_simulado'

// Reglas comerciales. El servidor las vuelve a aplicar; aquí solo sirven para la vista previa.
export const UMBRAL_MAYORISTA = 24
export const PCT_MAYORISTA = 20
export const PCT_BIENVENIDA = 5

export type ResultadoValidacion =
  | { ok: true; datos: SolicitudValida }
  | { ok: false; errores: Record<string, string> }

const RE_SKU = /^[A-Z]{2}-[0-9]{3}$/
const RE_TELEFONO = /^\+?[0-9]{7,15}$/
const RE_CAMPANA = /^[A-Za-z0-9_-]{1,40}$/

// eslint-disable-next-line no-control-regex
const limpiar = (v: unknown) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]/g, ' ').trim() : '')

export const normalizarTelefono = (v: string) => v.replace(/[\s()-]/g, '')

export const campanaValida = (v: string | null | undefined): string | null =>
  v && RE_CAMPANA.test(v) ? v : null

/** Copia únicamente los campos conocidos. Precios o totales recibidos se descartan aquí. */
export function validarSolicitud(entrada: unknown, exigirPago = true): ResultadoValidacion {
  const errores: Record<string, string> = {}
  const e = (entrada ?? {}) as Record<string, unknown>

  const metodoCorrecto = e.metodo_pago === 'contra_entrega' || e.metodo_pago === 'pago_simulado'
  if (exigirPago && !metodoCorrecto) {
    errores.metodo_pago = 'Selecciona un método de pago.'
  }

  const nombre = limpiar(e.nombre)
  if (nombre.length < LIMITES.nombreMin || nombre.length > LIMITES.nombreMax) {
    errores.nombre = `Escribe un nombre de ${LIMITES.nombreMin} a ${LIMITES.nombreMax} caracteres.`
  }

  const telefonoCrudo = limpiar(e.telefono)
  const telefono = normalizarTelefono(telefonoCrudo)
  if (telefonoCrudo.length > LIMITES.telefonoMaxEntrada || !RE_TELEFONO.test(telefono)) {
    errores.telefono = 'Escribe un teléfono válido, solo con números.'
  }

  const vehiculo = limpiar(e.vehiculo)
  if (vehiculo.length < LIMITES.vehiculoMin || vehiculo.length > LIMITES.vehiculoMax) {
    errores.vehiculo = 'Indica marca, línea y año del vehículo.'
  }

  if (e.tipo_cliente !== 'taller' && e.tipo_cliente !== 'particular') {
    errores.tipo_cliente = 'Selecciona el tipo de cliente.'
  }

  if (e.autoriza_datos !== true || e.version_aviso !== VERSION_AVISO) {
    errores.autoriza_datos = 'Debes autorizar el tratamiento de datos para enviar la solicitud.'
  }

  const crudos = Array.isArray(e.items) ? e.items : []
  const items: ItemSolicitud[] = crudos.map((i) => {
    const item = (i ?? {}) as Record<string, unknown>
    return { sku: limpiar(item.sku), cantidad: item.cantidad as number }
  })
  const itemsCorrectos =
    items.length >= 1 &&
    items.length <= LIMITES.itemsMax &&
    new Set(items.map((i) => i.sku)).size === items.length &&
    items.every(
      (i) => RE_SKU.test(i.sku) && Number.isInteger(i.cantidad) && i.cantidad >= 1 && i.cantidad <= LIMITES.cantidadMax,
    )
  if (!itemsCorrectos) {
    errores.items = 'Agrega al menos un producto con una cantidad válida.'
  }

  if (Object.keys(errores).length > 0) return { ok: false, errores }

  return {
    ok: true,
    datos: {
      nombre,
      telefono,
      vehiculo,
      tipo_cliente: e.tipo_cliente as 'taller' | 'particular',
      autoriza_datos: true,
      autoriza_marketing: e.autoriza_marketing === true,
      version_aviso: VERSION_AVISO,
      campana: campanaValida(typeof e.campana === 'string' ? e.campana : null),
      ...(metodoCorrecto ? { metodo_pago: e.metodo_pago as MetodoPago } : {}),
      modo_mayorista: e.modo_mayorista === true,
      items,
    },
  }
}

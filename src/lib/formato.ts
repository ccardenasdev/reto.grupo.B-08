export const ESTADOS: Record<string, string> = {
  recibida: 'Recibida',
  en_revision: 'En revisión',
  precio_enviado: 'Precio enviado',
  aprobada: 'Aprobada',
  perdida: 'Perdida',
  alistada: 'Alistada',
  en_ruta: 'En ruta',
  entregada: 'Entregada',
}

export const CANALES: Record<string, string> = {
  web: 'Web',
  whatsapp: 'WhatsApp',
  telefono: 'Teléfono',
  mostrador: 'Mostrador',
  instagram: 'Instagram',
  correo: 'Correo',
}

const moneda = new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', maximumFractionDigits: 0 })
const fechaHora = new Intl.DateTimeFormat('es-CO', { dateStyle: 'medium', timeStyle: 'short' })

export const cop = (n: number) => moneda.format(n)
export const fecha = (iso: string | null) => (iso ? fechaHora.format(new Date(iso)) : '—')

export function horasTexto(horas: number) {
  if (horas < 1) return `${Math.round(horas * 60)} min`
  return `${horas.toFixed(1).replace('.', ',')} h`
}

const ERRORES: Record<string, string> = {
  no_autorizado: 'No tienes permiso para esta operación.',
  motivo_obligatorio: 'Escribe el motivo.',
  transicion_invalida: 'Ese cambio de estado no está permitido.',
  items_sin_confirmar: 'Bodega debe confirmar todos los productos antes de alistar.',
  stock_insuficiente: 'No hay stock suficiente para este movimiento.',
  datos_invalidos: 'Revisa los datos ingresados.',
  estado_no_permite_descuento: 'El descuento solo se pide antes de enviar el precio.',
  cancelacion_no_permitida: 'Solo se puede cancelar un pago pendiente.',
  no_encontrado: 'No encontramos ese registro.',
}

export function mensajeError(e: { message?: string } | null | undefined) {
  const clave = Object.keys(ERRORES).find((k) => e?.message?.includes(k))
  return clave ? ERRORES[clave] : 'No se pudo completar la operación.'
}

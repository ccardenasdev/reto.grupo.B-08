// El número de la tienda viene de una variable de entorno.
const NUMERO_TIENDA = String(import.meta.env.VITE_WHATSAPP_NUMBER ?? '').replace(/\D/g, '')

export const whatsappConfigurado = NUMERO_TIENDA.length > 0

/** Un celular colombiano de 10 dígitos necesita el indicativo para abrir el chat. */
export function numeroWhatsapp(telefono: string) {
  const digitos = telefono.replace(/\D/g, '')
  return digitos.length === 10 && digitos.startsWith('3') ? `57${digitos}` : digitos
}

const enlace = (numero: string, mensaje: string) => `https://wa.me/${numero}?text=${encodeURIComponent(mensaje)}`

export const enlaceTienda = (mensaje: string) => enlace(NUMERO_TIENDA, mensaje)
export const enlaceCliente = (telefono: string, mensaje: string) => enlace(numeroWhatsapp(telefono), mensaje)

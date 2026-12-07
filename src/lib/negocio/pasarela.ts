// Pasarela Carsystem Pay en el panel: tipos de las funciones pasarela_panel_* y la exportación a CSV.

export const ESTADOS_PAGO = ['APROBADO', 'RECHAZADO', 'PENDIENTE', 'EN_PROCESO', 'CANCELADO', 'ERROR'] as const
export type EstadoPago = (typeof ESTADOS_PAGO)[number]
export const METODOS_PAGO = ['PSE', 'TARJETA_CREDITO', 'TARJETA_DEBITO'] as const
export type MetodoPagoPasarela = (typeof METODOS_PAGO)[number]

export const NOMBRE_ESTADO: Record<string, string> = {
  APROBADO: 'Aprobado', RECHAZADO: 'Rechazado', PENDIENTE: 'Pendiente', EN_PROCESO: 'En proceso',
  CANCELADO: 'Cancelado', ERROR: 'Error temporal',
}
export const NOMBRE_METODO: Record<string, string> = {
  PSE: 'PSE', TARJETA_CREDITO: 'Tarjeta de crédito', TARJETA_DEBITO: 'Tarjeta débito',
}

export type PagoPasarela = {
  id_transaccion: string
  id_pago: string
  referencia_pago: string
  estado: EstadoPago
  valor: number
  moneda: string
  metodo_pago: MetodoPagoPasarela
  concepto: string
  descripcion: string | null
  fecha: string
  fecha_actualizacion: string
  fecha_procesamiento: string | null
  duracion_ms: number | null
  codigo_respuesta: string | null
  mensaje: string | null
  proveedor: string
  identificador_proveedor: string | null
  cliente: { nombre: string; correo: string; telefono: string | null }
}

export type DetallePago = PagoPasarela & {
  historial: { estado_anterior: string | null; estado_nuevo: string; descripcion: string; usuario_responsable: string; fecha_evento: string }[]
  idempotencia: {
    estado: string
    intentos: number
    fecha_creacion: string
    fecha_finalizacion: string | null
    fecha_expiracion: string
    detalle_intentos: { numero: number; resultado: string; codigo_http: number | null; detalle: string | null }[]
  } | null
  pedido: { codigo: string; estado_pago: string } | null
}

export type PuntoSerie = { periodo: string; total: number; aprobados: number; rechazados: number; pendientes: number; valor_aprobado: number }

export type ResumenPasarela = {
  total_transacciones: number
  aprobados: number
  rechazados: number
  pendientes: number
  en_proceso: number
  cancelados: number
  con_error: number
  valor_total_solicitado: number
  valor_total_procesado: number
  tasa_aprobacion_pct: number
  tasa_rechazo_pct: number
  tasa_aprobacion_resueltos_pct: number
  tiempo_promedio_procesamiento_ms: number | null
  por_metodo_pago: { metodo_pago: MetodoPagoPasarela; total: number; aprobados: number; valor_aprobado: number }[]
  serie: PuntoSerie[]
  granularidad: Granularidad
}

export type ListaPagos = { items: PagoPasarela[]; total: number; pagina: number; limite: number; paginas: number }

export type Granularidad = 'dia' | 'semana' | 'mes'
export type FiltrosPagos = { desde?: string; hasta?: string; estado?: string; metodo_pago?: string; referencia?: string }

/** Quita los filtros vacíos antes de enviarlos a la base. */
export const filtrosLimpios = (f: FiltrosPagos & { granularidad?: Granularidad }) =>
  Object.fromEntries(Object.entries(f).filter(([, v]) => typeof v === 'string' && v.trim() !== '')) as Record<string, string>

// Una celda que empieza por =, +, -, @, tabulador o retorno se volvería fórmula al abrir el archivo en una hoja
// de cálculo: se antepone un apóstrofo. Los números negativos se dejan como están.
export function celdaCsv(v: unknown): string {
  if (v === null || v === undefined) return ''
  let s = String(v)
  if (/^[=+\-@\t\r]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s)) s = `'${s}`
  return /[",\n\r;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

/** CSV con BOM (para que Excel lea las tildes) y fin de línea CRLF. */
export function aCsv(filas: Record<string, unknown>[], columnas = filas[0] ? Object.keys(filas[0]) : []): string {
  const lineas = [columnas.join(','), ...filas.map((f) => columnas.map((c) => celdaCsv(f[c])).join(','))]
  return `﻿${lineas.join('\r\n')}\r\n`
}

export function descargarCsv(contenido: string, nombre: string) {
  const url = URL.createObjectURL(new Blob([contenido], { type: 'text/csv;charset=utf-8' }))
  const a = document.createElement('a')
  a.href = url
  a.download = nombre
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

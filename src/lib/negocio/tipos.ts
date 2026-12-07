// Lo que devuelve public.negocio_datos(). Solo lo pueden leer gerencia y el dueño.

export type Segmento = 'taller' | 'particular'

export type ConfigNegocio = {
  costo_max_por_venta_cop: number
  roas_umbral_minimo: number
  margen_minimo_pct: number
  plazo_seguimiento_minutos: number
  modo_jurado_2min: boolean
  max_mensajes_seguimiento: number
  actualizado_at: string
}

export type Campana = {
  campana_id: string
  nombre: string
  canal: string
  tipo: string
  codigo_enlace: string
  inversion_cop: number
  alcance: number
  interacciones: number
  clics: number
  mensajes: number
  contactos: number
  cotizaciones: number
  ventas: number
  valor_ventas_cop: number
  es_lanzamiento: boolean
  nota: string
}

export type Publicacion = {
  post_id: string
  fecha: string
  red: string
  formato: string
  tema: string
  texto: string
  campana_id: string
  pagada: boolean
  alcance: number
  interacciones: number
  clics_enlace: number
  mensajes_directos: number
  gatillo_psicologico: string
  segmento_objetivo: Segmento | 'ambos'
}

export type ProductoNegocio = {
  sku: string
  nombre: string
  categoria: string
  ubicacion: string
  precio_cop: number
  costo_promedio_cop: number
  tiempo_reposicion_dias: number
  stock_minimo: number
  /** Saldo real de los movimientos de bodega. */
  stock_fisico: number
  /** Lo que dice la hoja de inventario; null si el producto no está en ella. */
  stock_registrado: number | null
  unidades_vendidas_jul_sep: number
}

export type Oferta = {
  oferta_id: string
  nombre: string
  codigo: string
  porcentaje_descuento: number
  segmento_objetivo: Segmento | 'ambos'
  fecha_inicio: string
  fecha_fin: string
  activa: boolean
  descripcion: string | null
}

export type ArticuloKb = {
  id: string
  categoria: string
  pregunta: string
  respuesta_oficial: string
  palabras_clave: string
  aplica_segmento: Segmento | 'ambos'
  sku_relacionado: string | null
  activo: boolean
}

export type CasoGemini = { id: string; segmento: string; pregunta: string; accion: string }

export type VersionGemini = {
  version: string
  titulo: string
  activa: boolean
  system_prompt: string
  casos: CasoGemini[]
  creado_at: string
}

export type VarianteAb = {
  variante: string
  nombre: string
  asunto: string
  plantilla_msg1: string
  plantilla_msg2: string
  envios: number
  respuestas: number
  conversiones: number
}

export type Pqr = {
  pqr_id: string
  fecha: string
  venta_id: string
  cotizacion_id: string
  sku: string
  tipo: string
  canal: string
  descripcion: string
  estado: string
  dias_resolucion: number | null
  responsable: string
  categoria_esperada: string
  politica_esperada: string
  requiere_escalamiento: boolean
}

export type EventoMake = {
  id: number
  evento: 'seguimiento_sla_vencido' | 'alerta_roas_bajo_umbral'
  destino: string
  modo: 'jurado_2min' | 'produccion'
  http_status: number
  payload: Record<string, unknown>
  respuesta: Record<string, unknown>
  creado_at: string
}

export type ImportacionCsv = {
  id: number
  dataset: string
  filas_importadas: number
  columnas_excluidas: string[]
  creado_at: string
}

export type DatosNegocio = {
  config: ConfigNegocio
  campanas: Campana[]
  /** Solicitudes reales de la tienda por código de campaña (?c=). */
  atribucion: Record<string, { n: number; total_cop: number }>
  publicaciones: Publicacion[]
  productos: ProductoNegocio[]
  ofertas: Oferta[]
  base_conocimiento: ArticuloKb[]
  gemini: VersionGemini[]
  ab: VarianteAb[]
  pqr: Pqr[]
  make_eventos: EventoMake[]
  csv_importaciones: ImportacionCsv[]
  sla_pendientes: number
}

export type ClienteRfm = {
  cliente_codigo: string
  tipo_cliente: 'taller' | 'particular'
  modalidad_pago: string
  cupo_credito_cop: number
  recencia_dias: number
  frecuencia_compras: number
  monto_total_cop: number
  margen_aportado_cop: number
  r_score: number
  f_score: number
  m_score: number
  segmento_rfm: string
  ultima_compra: string
}

/** Una solicitud resumida, sin datos personales: solo lo que usan los 9 indicadores. */
export type SolicitudKpi = {
  estado: string
  canal: string
  tipo_cliente: 'taller' | 'particular'
  con_campana: boolean
  recibida_at: string
  precio_enviado_at: string | null
  alerta_make_at: string | null
  mensajes_enviados: number
  /** Productos distintos en la solicitud. */
  skus: number
}

/** Respuesta de negocio_tablero(): pestañas Cartera RFM e Indicadores. */
export type DatosTablero = {
  rfm: ClienteRfm[]
  solicitudes: SolicitudKpi[]
  avisos_sla_total: number
}

/** Fecha de hoy en Colombia, como AAAA-MM-DD. */
export function hoyColombia(): string {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'America/Bogota' })
}

// Port del lector de CSV de frente-de-negocio/src/engine/csv.mjs. Corre en el navegador: las columnas
// con datos personales se descartan aquí, antes de enviar nada, y la base solo lee columnas conocidas.

export const DATASETS_CSV = ['campanas', 'inventario', 'pqr', 'base_conocimiento'] as const
export type DatasetCsv = (typeof DATASETS_CSV)[number]

const COLUMNAS_PII_SIEMPRE = new Set(['cliente_id', 'telefono', 'celular', 'correo', 'email', 'direccion', 'documento'])

export type FilaCsv = Record<string, string | number>

export function parsearCsv(texto: string, { permitirNombreEntidad = false } = {}) {
  const excluidasSet = new Set(COLUMNAS_PII_SIEMPRE)
  if (!permitirNombreEntidad) excluidasSet.add('nombre')

  const limpio = String(texto ?? '').replace(/^﻿/, '').trim()
  if (!limpio) return { encabezado: [] as string[], excluidas: [] as string[], filas: [] as FilaCsv[] }

  const filas: string[][] = []
  let fila: string[] = []
  let celda = ''
  let comillas = false

  for (let i = 0; i < limpio.length; i++) {
    const c = limpio[i]
    if (comillas) {
      if (c === '"' && limpio[i + 1] === '"') {
        celda += '"'
        i++
      } else if (c === '"') {
        comillas = false
      } else {
        celda += c
      }
    } else if (c === '"') {
      comillas = true
    } else if (c === ',') {
      fila.push(celda)
      celda = ''
    } else if (c === '\n') {
      fila.push(celda.replace(/\r$/, ''))
      filas.push(fila)
      fila = []
      celda = ''
    } else {
      celda += c
    }
  }
  if (celda || fila.length) {
    fila.push(celda.replace(/\r$/, ''))
    filas.push(fila)
  }

  const encabezado = (filas.shift() ?? []).map((h) => h.trim())
  const objetos = filas
    .filter((f) => f.some((v) => String(v ?? '').trim() !== ''))
    .map((f) => {
      const o: FilaCsv = {}
      encabezado.forEach((k, idx) => {
        if (!k || excluidasSet.has(k.toLowerCase())) return
        const val = (f[idx] ?? '').trim()
        o[k] = val !== '' && /^-?\d+(\.\d+)?$/.test(val) && !/^0\d/.test(val) ? Number(val) : val
      })
      return o
    })

  const excluidas = encabezado.filter((k) => excluidasSet.has(k.toLowerCase()))
  return { encabezado, excluidas, filas: objetos }
}

export const PLANTILLAS_CSV: Record<DatasetCsv, string> = {
  campanas: 'campana_id,nombre,canal,tipo,inversion_cop,alcance,clics,mensajes,cotizaciones,ventas,valor_ventas_cop',
  inventario: 'sku,stock_registrado,stock_minimo,tiempo_reposicion_dias,unidades_vendidas_jul_sep',
  pqr: 'pqr_id,fecha,sku,tipo,canal,descripcion,estado,categoria_esperada,politica_esperada',
  base_conocimiento: 'id,categoria,pregunta,respuesta_oficial,palabras_clave,aplica_segmento,sku_relacionado',
}

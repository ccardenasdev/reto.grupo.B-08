export type FilaExcel = Record<string, unknown>
export type HojaExcel = { nombre: string; filas: FilaExcel[] }

export const tituloColumna = (k: string) => {
  const t = k.replace(/_/g, ' ')
  return t.charAt(0).toUpperCase() + t.slice(1)
}

const ISO = /^\d{4}-\d{2}-\d{2}T/
const fechaHora = new Intl.DateTimeFormat('es-CO', { dateStyle: 'short', timeStyle: 'short' })

/** Valor legible. Las fechas y booleanos salen como texto; los números siguen siendo números. */
export function valorCelda(v: unknown): string | number | null {
  if (v === null || v === undefined || v === '') return null
  if (typeof v === 'number') return v
  if (typeof v === 'boolean') return v ? 'Sí' : 'No'
  const t = String(v)
  return ISO.test(t) ? fechaHora.format(new Date(t)) : t
}

// La variante universal no usa Web Workers, que la CSP del sitio no permite.
export async function descargarExcel(hojas: HojaExcel[], nombreArchivo: string) {
  const { default: escribir } = await import('write-excel-file/universal')
  const conDatos = hojas.filter((h) => h.filas.length > 0)
  const sheets = conDatos.map((h) => {
    const columnas = Object.keys(h.filas[0])
    return {
      sheet: h.nombre.slice(0, 31),
      stickyRowsCount: 1,
      columns: columnas.map(() => ({ width: 20 })),
      data: [
        columnas.map((c) => ({ value: tituloColumna(c), fontWeight: 'bold' as const })),
        ...h.filas.map((f) => columnas.map((c) => ({ value: valorCelda(f[c]) ?? undefined }))),
      ],
    }
  })
  const blob = await escribir(sheets).toBlob()
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = nombreArchivo
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}

// Tipos de scripts/plantillas-correo.mjs, para importarlo desde las pruebas.
export type Plantilla = {
  archivo: string
  asunto: string
  etiqueta: string
  tono: string
  titulo: string
  previa: string
  motivo: string
  cuerpo: () => string[]
}

export const PLANTILLAS: Record<string, Plantilla>
export function generarHtml(clave: string): string
export function renderizar(clave: string, variables: Record<string, string>): string

import { campanaValida } from '../../supabase/functions/_shared/validacion'

const CLAVE = 'carsystem.cmp'

export function guardarCampanaDesdeUrl(search: string) {
  const valor = campanaValida(new URLSearchParams(search).get('cmp'))
  if (!valor) return
  try {
    sessionStorage.setItem(CLAVE, valor)
  } catch {
    /* El almacenamiento puede estar bloqueado; la campaña es opcional. */
  }
}

export function leerCampana(): string | null {
  try {
    return campanaValida(sessionStorage.getItem(CLAVE))
  } catch {
    return null
  }
}

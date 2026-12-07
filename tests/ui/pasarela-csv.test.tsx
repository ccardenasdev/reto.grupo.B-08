import { describe, expect, it } from 'vitest'
import { aCsv, celdaCsv, filtrosLimpios } from '../../src/lib/negocio/pasarela'

describe('CSV de la pasarela', () => {
  it('neutraliza fórmulas y deja los números como están', () => {
    expect(celdaCsv('=HYPERLINK("http://x")')).toBe(`"'=HYPERLINK(""http://x"")"`)
    expect(celdaCsv('+57 300')).toBe("'+57 300")
    expect(celdaCsv('@SUM(A1)')).toBe("'@SUM(A1)")
    expect(celdaCsv('-cmd')).toBe("'-cmd")
    expect(celdaCsv('-1500.5')).toBe('-1500.5')
    expect(celdaCsv(150000)).toBe('150000')
    expect(celdaCsv(null)).toBe('')
  })

  it('arma el archivo con BOM, encabezado y CRLF', () => {
    const csv = aCsv([{ referencia_pago: 'ORD-1', valor: 10, codigo_respuesta: 'a,b' }])
    expect(csv).toBe('\uFEFFreferencia_pago,valor,codigo_respuesta\r\nORD-1,10,"a,b"\r\n')
  })

  it('no envía filtros vacíos', () => {
    expect(filtrosLimpios({ desde: '', estado: 'APROBADO', referencia: '  ' })).toEqual({ estado: 'APROBADO' })
  })
})

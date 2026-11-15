// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { CarritoProvider } from '../../src/lib/carrito'
import { filtrarProductos, type Producto } from '../../src/lib/catalogo'
import { FilaSolicitud, type FilaBandeja } from '../../src/pages/panel/Bandeja'
import { ResultadoPedido } from '../../src/pages/Seguimiento'
import Solicitud from '../../src/pages/Solicitud'

const enviarSolicitud = vi.hoisted(() => vi.fn())
vi.mock('../../src/lib/api', async (original) => ({
  ...(await original<typeof import('../../src/lib/api')>()),
  enviarSolicitud,
}))
vi.mock('../../src/lib/catalogo', async (original) => ({
  ...(await original<typeof import('../../src/lib/catalogo')>()),
  useCatalogo: () => ({ productos: [], cargando: false, error: false }),
}))

vi.mock('../../src/lib/cuenta', () => ({
  useCuenta: () => ({ session: null, perfil: null, cargando: false, refrescar: () => {} }),
}))

afterEach(cleanup)

const PAYLOADS = [
  '<img src=x onerror="window.__xss=1">',
  '<script>window.__xss=1</script>',
  '"><svg onload="window.__xss=1">',
]

describe('XSS', () => {
  it.each(PAYLOADS)('la bandeja muestra %s como texto', (payload) => {
    const fila: FilaBandeja = {
      id: '1', codigo: 'ABC', estado: 'recibida', canal: 'web', tipo_cliente: 'taller',
      vehiculo: payload, asesor_id: null, asignada_a_mi: null, asesor_nombre: null,
      nombre: payload, telefono: '***-***-1234', horas: 1, alerta_4h: false, total_cop: 100,
    }
    const { container } = render(
      <MemoryRouter>
        <ul><FilaSolicitud s={fila} puedeTomar={false} alTomar={() => {}} /></ul>
      </MemoryRouter>,
    )
    expect(container.textContent).toContain(payload)
    expect(container.querySelector('img, script, svg')).toBeNull()
    expect((window as unknown as { __xss?: number }).__xss).toBeUndefined()
  })

  it.each(PAYLOADS)('el seguimiento muestra %s como texto', (payload) => {
    const { container } = render(
      <ResultadoPedido r={{ estado: 'recibida', recibida_at: '2026-11-08T10:00:00Z', items: [{ producto: payload, cantidad: 1 }] }} />,
    )
    expect(container.textContent).toContain(payload)
    expect(container.querySelector('img, script, svg')).toBeNull()
  })

  it('ningún archivo del frontend usa inserción de HTML ni referencia la service_role', () => {
    const recorrer = (d: string): string[] =>
      readdirSync(d).flatMap((f) => {
        const r = join(d, f)
        return statSync(r).isDirectory() ? recorrer(r) : [r]
      })
    for (const archivo of recorrer(join(process.cwd(), 'src'))) {
      const t = readFileSync(archivo, 'utf8')
      expect(t, archivo).not.toMatch(/dangerouslySetInnerHTML|\.innerHTML|document\.write|eval\(/)
      expect(t, archivo).not.toMatch(/service_role|SERVICE_ROLE/i)
    }
  })
})

describe('Formulario de solicitud', () => {
  const montar = () =>
    render(
      <MemoryRouter>
        <CarritoProvider><Solicitud /></CarritoProvider>
      </MemoryRouter>,
    )

  it('las autorizaciones arrancan sin marcar', () => {
    montar()
    const casillas = screen.getAllByRole('checkbox') as HTMLInputElement[]
    expect(casillas).toHaveLength(2)
    expect(casillas.every((c) => !c.checked)).toBe(true)
  })

  it('sin autorización de datos no se envía', () => {
    sessionStorage.setItem('carsystem.carrito', JSON.stringify({ 'FI-602': 1 }))
    enviarSolicitud.mockClear()
    montar()
    fireEvent.change(screen.getByLabelText('Nombre'), { target: { value: 'Prueba Uno' } })
    fireEvent.change(screen.getByLabelText('Teléfono'), { target: { value: '3000001234' } })
    fireEvent.change(screen.getByLabelText('Tipo de cliente'), { target: { value: 'taller' } })
    fireEvent.change(screen.getByLabelText(/Vehículo/), { target: { value: 'Chevrolet Sail 2016' } })
    fireEvent.click(screen.getByRole('button', { name: 'Enviar solicitud' }))
    expect(screen.getByText(/Debes autorizar el tratamiento/)).toBeTruthy()
    expect(enviarSolicitud).not.toHaveBeenCalled()
  })

  it('el campo trampa no es accesible para personas', () => {
    montar()
    expect(document.getElementById('sitio_web')?.getAttribute('tabindex')).toBe('-1')
    expect(document.getElementById('sitio_web')?.closest('[aria-hidden="true"]')).toBeTruthy()
  })
})

describe('Búsqueda', () => {
  const p = (sku: string, c: Partial<Producto['compatibilidades'][0]>): Producto =>
    ({
      sku, nombre: sku, referencia: sku, marca: 'X',
      compatibilidades: [{ marca: null, modelo: null, anio_desde: null, anio_hasta: null, motor: null, condicion: null, requiere_asesor: false, ...c }],
    }) as Producto
  const lista = [
    p('CON-ANIOS', { marca: 'Chevrolet', modelo: 'Sail', anio_desde: 2013, anio_hasta: 2019 }),
    p('SIN-ANIOS', { marca: 'Chevrolet', modelo: 'Sail', requiere_asesor: true }),
    p('OTRA', { marca: 'Mazda', modelo: '3', anio_desde: 2014, anio_hasta: 2019 }),
  ]
  const skus = (f: Partial<Parameters<typeof filtrarProductos>[1]>) =>
    filtrarProductos(lista, { texto: '', marca: '', modelo: '', anio: '', ...f }).map((x) => x.sku)

  it('filtra por marca, línea y año', () => {
    expect(skus({ marca: 'Mazda' })).toEqual(['OTRA'])
    expect(skus({ marca: 'Chevrolet', modelo: 'Sail', anio: '2015' })).toEqual(['CON-ANIOS', 'SIN-ANIOS'])
  })
  it('un producto sin años no desaparece al filtrar por año', () => {
    expect(skus({ anio: '2030' })).toEqual(['SIN-ANIOS'])
  })
})

describe('Configuración', () => {
  const cabeceras = Object.fromEntries(
    (JSON.parse(readFileSync('vercel.json', 'utf8')).headers[0].headers as { key: string; value: string }[]).map((h) => [h.key, h.value]),
  )
  it('vercel.json declara todas las cabeceras', () => {
    expect(cabeceras['Content-Security-Policy']).toContain("frame-ancestors 'none'")
    expect(cabeceras['Content-Security-Policy']).toContain("script-src 'self'")
    expect(cabeceras['Content-Security-Policy']).not.toContain('unsafe')
    expect(cabeceras['Strict-Transport-Security']).toContain('max-age=')
    expect(cabeceras['X-Frame-Options']).toBe('DENY')
    expect(cabeceras['X-Content-Type-Options']).toBe('nosniff')
    expect(cabeceras['Referrer-Policy']).toBeTruthy()
    expect(cabeceras['Permissions-Policy']).toBeTruthy()
  })
  it('.env está ignorado', () => {
    const g = readFileSync('.gitignore', 'utf8')
    expect(g).toMatch(/^\.env$/m)
    expect(g).toMatch(/^data\/$/m)
  })
})

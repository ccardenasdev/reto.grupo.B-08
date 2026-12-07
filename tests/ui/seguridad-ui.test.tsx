// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { useState } from 'react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { CarritoProvider } from '../../src/lib/carrito'
import { filtrarProductos, type Producto } from '../../src/lib/catalogo'
import { FilaSolicitud, type FilaBandeja } from '../../src/pages/panel/Bandeja'
import type { PanelMarketing } from '../../src/lib/negocio/marketing'
import type { ClienteRfm, DatosNegocio, VersionGemini } from '../../src/lib/negocio/tipos'
import { Confirmar, Modal } from '../../src/pages/panel/negocio/comun'
import Contenidos from '../../src/pages/panel/negocio/Contenidos'
import { MatrizRoasCpa } from '../../src/pages/panel/negocio/graficos'
import Rfm from '../../src/pages/panel/negocio/Rfm'
import { ResultadoPedido } from '../../src/pages/Seguimiento'
import Solicitud from '../../src/pages/Solicitud'

const enviarSolicitud = vi.hoisted(() => vi.fn())
const rpc = vi.hoisted(() => vi.fn())
vi.mock('../../src/lib/supabase', async (original) => ({
  ...(await original<typeof import('../../src/lib/supabase')>()),
  supabase: { rpc },
}))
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

  const conManejadores = (raiz: Element) =>
    [...raiz.querySelectorAll('*')].some((el) => [...el.attributes].some((a) => a.name.toLowerCase().startsWith('on')))

  it.each(PAYLOADS)('la pestaña Cartera RFM y su detalle muestran %s como texto', (payload) => {
    const cliente: ClienteRfm = {
      cliente_codigo: 'CLI-X1', tipo_cliente: 'taller', modalidad_pago: payload, cupo_credito_cop: 0, recencia_dias: 3,
      frecuencia_compras: 2, monto_total_cop: 100000, margen_aportado_cop: 20000, r_score: 5, f_score: 4, m_score: 3,
      segmento_rfm: payload, ultima_compra: '2026-11-01',
    }
    const { container } = render(
      <Rfm datos={{} as DatosNegocio} tablero={{ rfm: [cliente], solicitudes: [], avisos_sla_total: 0 }} errorTablero="" recargar={async () => {}} />,
    )
    expect(container.textContent).toContain(payload)
    // El detalle se abre en un modal fuera del contenedor (portal): también va como texto.
    fireEvent.click(screen.getByRole('button', { name: 'CLI-X1' }))
    const dialogo = screen.getByRole('dialog')
    expect(dialogo.textContent).toContain(payload)
    for (const raiz of [container, dialogo]) {
      expect(raiz.querySelector('img, script')).toBeNull()
      expect(conManejadores(raiz)).toBe(false)
    }
  })

  it.each(PAYLOADS)('la matriz ROAS muestra %s como texto', (payload) => {
    const campana = {
      campana_id: 'CMP-X', nombre: payload, inversion_cop: 500000, costo_por_venta_cop: 250000, roas: 1.2,
      escenario_recorte: { roas: 1.5, costo_por_venta_cop: 200000 }, valor_ventas_cop: 600000, roas_bajo_umbral: true, tasa_cierre_pct: 30,
    } as unknown as PanelMarketing['campanas'][number]
    const { container } = render(
      <MatrizRoasCpa campanas={[campana]} umbrales={{ costo_max_por_venta_cop: 220000, roas_umbral_minimo: 2.5 }} recorte={20} />,
    )
    fireEvent.click(screen.getByRole('button', { name: /CMP-X/ }))
    expect(container.textContent).toContain(payload)
    expect(container.querySelector('img, script')).toBeNull()
    expect(conManejadores(container)).toBe(false)
  })

  it('la pestaña Cartera RFM sin clientes muestra un aviso', () => {
    const { container } = render(
      <Rfm datos={{} as DatosNegocio} tablero={{ rfm: [], solicitudes: [], avisos_sla_total: 0 }} errorTablero="" recargar={async () => {}} />,
    )
    expect(container.textContent).toContain('Aún no hay clientes en la cartera RFM.')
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

describe('Modales del frente de negocio', () => {
  function ConBoton() {
    const [abierto, setAbierto] = useState(false)
    return (
      <>
        <button type="button" onClick={() => setAbierto(true)}>Abrir</button>
        <Modal abierto={abierto} titulo="Detalle" alCerrar={() => setAbierto(false)}><input aria-label="Campo" /></Modal>
      </>
    )
  }

  it('el modal toma el foco, lo mantiene adentro y lo devuelve al cerrar con Escape', () => {
    render(<ConBoton />)
    const abrir = screen.getByRole('button', { name: 'Abrir' })
    abrir.focus()
    fireEvent.click(abrir)
    const dialogo = screen.getByRole('dialog', { name: 'Detalle' })
    expect(dialogo.getAttribute('aria-modal')).toBe('true')
    expect(dialogo.contains(document.activeElement)).toBe(true)

    screen.getByLabelText('Campo').focus()
    fireEvent.keyDown(document, { key: 'Tab' })
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Cerrar' }))

    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(document.activeElement).toBe(abrir)
  })

  it('con dos modales, Escape cierra solo el de arriba', () => {
    const cerrarBase = vi.fn()
    const cerrarConfirmacion = vi.fn()
    render(
      <>
        <Modal abierto titulo="Base" alCerrar={cerrarBase}>Contenido</Modal>
        <Confirmar abierto titulo="¿Seguro?" textoConfirmar="Sí" alConfirmar={() => {}} alCerrar={cerrarConfirmacion}>Texto</Confirmar>
      </>,
    )
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(cerrarConfirmacion).toHaveBeenCalledTimes(1)
    expect(cerrarBase).not.toHaveBeenCalled()
  })

  it('activar otra versión de Gemini pide confirmación antes de llamar a la base', async () => {
    rpc.mockReset()
    rpc.mockResolvedValue({ data: null, error: null })
    const recargar = vi.fn(async () => {})
    const version = (v: string, activa: boolean): VersionGemini => ({ version: v, titulo: `Título ${v}`, activa, system_prompt: 'Instrucciones', casos: [], creado_at: '' })
    const datos = { gemini: [version('v1', true), version('v2', false)], productos: [], pqr: [], ab: [], base_conocimiento: [] } as unknown as DatosNegocio
    render(
      <MemoryRouter initialEntries={['/panel/negocio?pestana=contenidos&vista=instrucciones']}>
        <Contenidos datos={datos} tablero={null} errorTablero="" recargar={recargar} />
      </MemoryRouter>,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Activar' }))
    expect(rpc).not.toHaveBeenCalled()
    const dialogo = screen.getByRole('dialog', { name: 'Cambiar la versión activa' })
    fireEvent.click(within(dialogo).getByRole('button', { name: 'Activar' }))
    await waitFor(() => expect(rpc).toHaveBeenCalledWith('negocio_activar_gemini', { p_version: 'v2' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(recargar).toHaveBeenCalled()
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

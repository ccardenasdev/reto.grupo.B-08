// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CampoClave } from '../../src/components/formulario'
import { errorClaveNueva, mensajeAuth, qrComoImagen, requisitosClave } from '../../src/lib/auth'
import Acceso from '../../src/pages/cuenta/Acceso'

const auth = vi.hoisted(() => ({
  signUp: vi.fn(),
  signInWithPassword: vi.fn(),
  resetPasswordForEmail: vi.fn(),
  resend: vi.fn(),
}))

vi.mock('../../src/lib/supabase', async (original) => ({
  ...(await original<typeof import('../../src/lib/supabase')>()),
  supabase: { auth },
}))
vi.mock('../../src/lib/cuenta', () => ({
  useCuenta: () => ({ session: null, perfil: null, cargando: false, mfaPendiente: false, refrescar: () => {} }),
}))

beforeEach(() => {
  for (const f of Object.values(auth)) f.mockReset()
})
afterEach(cleanup)

const abrir = (url = '/cuenta') =>
  render(
    <MemoryRouter initialEntries={[url]}>
      <Acceso />
    </MemoryRouter>,
  )

const escribir = (etiqueta: RegExp | string, valor: string) =>
  fireEvent.change(screen.getByLabelText(etiqueta, { selector: 'input' }), { target: { value: valor } })

function llenarRegistro(cambios: Partial<Record<'clave' | 'confirmacion', string>> = {}) {
  escribir(/Nombre completo/, 'Taller El Pistón')
  escribir(/Teléfono/, '300 123 4567')
  fireEvent.click(screen.getByLabelText(/^Taller/))
  escribir(/Correo electrónico/, 'taller@prueba.co')
  escribir(/^Contraseña$/, cambios.clave ?? 'Repuestos2026')
  escribir(/Confirma la contraseña/, cambios.confirmacion ?? 'Repuestos2026')
  fireEvent.click(screen.getByRole('checkbox', { name: /Autorizo el tratamiento/ }))
}

describe('Reglas de la contraseña', () => {
  it('pide 8 caracteres, mayúscula, minúscula y número, como Supabase Auth', () => {
    expect(requisitosClave('Repuestos2026').every((r) => r.cumple)).toBe(true)
    expect(errorClaveNueva('repuestos2026')).toMatch(/mayúscula/)
    expect(errorClaveNueva('REPUESTOS2026')).toMatch(/minúscula/)
    expect(errorClaveNueva('Repuestos')).toMatch(/número/)
    expect(errorClaveNueva('Re2')).toMatch(/8 caracteres/)
    // Supabase solo cuenta A-Z: una Ñ no reemplaza a la mayúscula.
    expect(errorClaveNueva('ñandú2026')).toMatch(/mayúscula/)
  })

  it('traduce los errores de Auth sin revelar detalles internos', () => {
    expect(mensajeAuth({ code: 'invalid_credentials' })).toBe('Correo o contraseña incorrectos.')
    expect(mensajeAuth({ code: 'otp_expired' })).toMatch(/venció/)
    expect(mensajeAuth({ status: 429 })).toMatch(/Espera/)
    expect(mensajeAuth({ code: 'algo_nuevo', message: 'pq: relation auth.users' })).not.toMatch(/auth\.users/)
  })
})

describe('QR de la verificación en dos pasos', () => {
  it('se muestra como imagen codificada, aunque el SVG traiga #', () => {
    const qr = qrComoImagen('data:image/svg+xml;utf-8,<svg xmlns="http://www.w3.org/2000/svg"><rect fill="#000"/></svg>')
    expect(qr.startsWith('data:image/svg+xml;charset=utf-8,%3Csvg')).toBe(true)
    expect(qr).not.toContain('#')
    expect(qrComoImagen('data:image/png;base64,AAAA')).toBe('data:image/png;base64,AAAA')
  })
})

describe('Ver la contraseña', () => {
  it('el botón alterna entre ocultarla y mostrarla', () => {
    render(<CampoClave id="c" etiqueta="Contraseña" value="Secreta1" onChange={() => {}} />)
    const campo = screen.getByLabelText('Contraseña', { selector: 'input' })
    const boton = screen.getByRole('button', { name: 'Mostrar contraseña' })
    expect(campo).toHaveProperty('type', 'password')
    expect(boton.getAttribute('aria-pressed')).toBe('false')
    fireEvent.click(boton)
    expect(campo).toHaveProperty('type', 'text')
    expect(screen.getByRole('button', { name: 'Ocultar contraseña' }).getAttribute('aria-pressed')).toBe('true')
    fireEvent.click(screen.getByRole('button', { name: 'Ocultar contraseña' }))
    expect(campo).toHaveProperty('type', 'password')
  })

  it('está en el ingreso y en las dos contraseñas del registro', () => {
    abrir()
    expect(screen.getAllByRole('button', { name: 'Mostrar contraseña' })).toHaveLength(1)
    cleanup()
    abrir('/cuenta?registro=1')
    expect(screen.getAllByRole('button', { name: 'Mostrar contraseña' })).toHaveLength(2)
  })
})

describe('Registro', () => {
  it('no envía nada si la confirmación no coincide', async () => {
    abrir('/cuenta?registro=1')
    llenarRegistro({ confirmacion: 'Repuestos2025' })
    fireEvent.click(screen.getByRole('button', { name: 'Crear cuenta' }))
    expect(await screen.findByText('Las contraseñas no coinciden.')).toBeTruthy()
    expect(auth.signUp).not.toHaveBeenCalled()
    expect(document.activeElement?.id).toBe('reg-confirmar')
  })

  it('no envía una contraseña débil ni sin autorizar los datos', async () => {
    abrir('/cuenta?registro=1')
    llenarRegistro({ clave: 'corta', confirmacion: 'corta' })
    fireEvent.click(screen.getByRole('checkbox', { name: /Autorizo el tratamiento/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Crear cuenta' }))
    expect(await screen.findByText(/Le falta: al menos 8 caracteres/)).toBeTruthy()
    expect(screen.getByText(/Debes autorizar el tratamiento/)).toBeTruthy()
    expect(auth.signUp).not.toHaveBeenCalled()
  })

  it('crea la cuenta con enlace de confirmación y guarda los datos hasta confirmar', async () => {
    auth.signUp.mockResolvedValue({ data: { user: { id: 'u1' }, session: null }, error: null })
    abrir('/cuenta?registro=1')
    llenarRegistro()
    fireEvent.click(screen.getByRole('button', { name: 'Crear cuenta' }))
    expect(await screen.findByRole('heading', { name: 'Revisa tu correo' })).toBeTruthy()
    expect(screen.getByText('taller@prueba.co')).toBeTruthy()
    expect(auth.signUp).toHaveBeenCalledWith({
      email: 'taller@prueba.co',
      password: 'Repuestos2026',
      options: {
        emailRedirectTo: `${window.location.origin}/cuenta/verificar`,
        data: {
          registro: {
            nombre: 'Taller El Pistón', telefono: '3001234567', tipo: 'taller',
            autoriza_marketing: false, version_aviso: 'v1-2026-11',
          },
        },
      },
    })
  })
})

describe('Ingreso y recuperación', () => {
  it('ofrece reenviar la confirmación si el correo no está confirmado', async () => {
    auth.signInWithPassword.mockResolvedValue({ data: {}, error: { code: 'email_not_confirmed', status: 400 } })
    auth.resend.mockResolvedValue({ data: {}, error: null })
    abrir()
    escribir(/Correo electrónico/, 'cliente@prueba.co')
    escribir(/^Contraseña$/, 'Repuestos2026')
    fireEvent.click(screen.getByRole('button', { name: 'Ingresar' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Reenviar enlace de confirmación' }))
    await waitFor(() =>
      expect(auth.resend).toHaveBeenCalledWith({
        type: 'signup', email: 'cliente@prueba.co', options: { emailRedirectTo: `${window.location.origin}/cuenta/verificar` },
      }),
    )
    expect(await screen.findByText(/Te enviamos un enlace nuevo/)).toBeTruthy()
  })

  it('la recuperación responde igual exista o no la cuenta', async () => {
    auth.resetPasswordForEmail.mockResolvedValue({ data: {}, error: null })
    abrir('/cuenta?vista=recuperar')
    escribir(/Correo electrónico/, 'quien-sabe@prueba.co')
    fireEvent.click(screen.getByRole('button', { name: 'Enviar enlace' }))
    expect(await screen.findByText(/Si existe una cuenta con/)).toBeTruthy()
    expect(auth.resetPasswordForEmail).toHaveBeenCalledWith('quien-sabe@prueba.co', {
      redirectTo: `${window.location.origin}/cuenta/verificar`,
    })
    expect(screen.getByRole('button', { name: /Puedes pedir otro en/ })).toHaveProperty('disabled', true)
  })
})

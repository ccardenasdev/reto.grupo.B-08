import type { Factor, User } from '@supabase/supabase-js'
import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { Campo, CampoCodigo, Mensaje } from '../../components/formulario'
import { CORREO_MAX, VIGENCIA_ENLACE, errorCorreo, mensajeAuth, qrComoImagen, urlVerificacion } from '../../lib/auth'
import { fecha } from '../../lib/formato'
import { supabase } from '../../lib/supabase'
import { Confirmar, Icono, Modal, Sello, useNotificar } from '../panel/negocio/comun'
import { useEspera } from './Acceso'
import { Bloque } from './Bloque'

type Props = { usuario: User | null; factores: Factor[]; recargar: () => Promise<void> }

export default function Seguridad({ usuario, factores, recargar }: Props) {
  const totp = factores.find((f) => f.factor_type === 'totp' && f.status === 'verified')
  return (
    <div className="space-y-5">
      <Correo usuario={usuario} />
      <Contrasena usuario={usuario} />
      <DosPasos factor={totp} recargar={recargar} />
      <Sesiones usuario={usuario} />
    </div>
  )
}

function Fila({ titulo, detalle, children }: { titulo: string; detalle: ReactNode; children?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-3">
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold break-all">{titulo}</p>
        <div className="text-sm text-suave">{detalle}</div>
      </div>
      {children}
    </div>
  )
}

// ——— Correo ————————————————————————————————————————————————————————————————————

function Correo({ usuario }: { usuario: User | null }) {
  const [abierto, setAbierto] = useState(false)
  const pendiente = usuario?.new_email
  return (
    <Bloque titulo="Correo electrónico" detalle="Con él ingresas y recibes los avisos de tu cuenta.">
      <Fila
        titulo={usuario?.email ?? '—'}
        detalle={usuario?.email_confirmed_at ? <Sello tono="ok">Confirmado</Sello> : <Sello tono="aviso">Sin confirmar</Sello>}
      >
        <button type="button" className="btn-secundario btn-compacto" onClick={() => setAbierto(true)}>Cambiar correo</button>
      </Fila>
      {pendiente && (
        <div className="mt-4">
          <Mensaje tipo="info">
            Hay un cambio pendiente a <strong className="break-all">{pendiente}</strong>. Se aplica cuando abras el enlace que
            enviamos. Hasta entonces sigues ingresando con tu correo actual.
          </Mensaje>
        </div>
      )}
      <CambiarCorreo abierto={abierto} actual={usuario?.email ?? ''} alCerrar={() => setAbierto(false)} />
    </Bloque>
  )
}

function CambiarCorreo({ abierto, actual, alCerrar }: { abierto: boolean; actual: string; alCerrar: () => void }) {
  const [nuevo, setNuevo] = useState('')
  const [errorCampo, setErrorCampo] = useState('')
  const [error, setError] = useState('')
  const [enviado, setEnviado] = useState('')
  const [enviando, setEnviando] = useState(false)

  useEffect(() => {
    if (!abierto) return
    setNuevo('')
    setErrorCampo('')
    setError('')
    setEnviado('')
  }, [abierto])

  const enviar = async (e?: FormEvent) => {
    e?.preventDefault()
    setError('')
    const err = errorCorreo(nuevo) || (nuevo.trim().toLowerCase() === actual.toLowerCase() ? 'Es el mismo correo que ya tienes.' : '')
    setErrorCampo(err)
    if (err) return document.getElementById('nuevo-correo')?.focus()
    setEnviando(true)
    const r = await supabase.auth.updateUser({ email: nuevo.trim() }, { emailRedirectTo: urlVerificacion() })
    setEnviando(false)
    if (r.error) return setError(mensajeAuth(r.error))
    setEnviado(nuevo.trim())
  }

  return (
    <Modal
      abierto={abierto}
      titulo="Cambiar correo"
      subtitulo="El cambio se aplica cuando lo confirmes desde tu correo."
      ancho="sm"
      alCerrar={alCerrar}
      pie={
        enviado ? (
          <button type="button" className="btn-primario btn-compacto" onClick={alCerrar}>Entendido</button>
        ) : (
          <>
            <button type="button" className="btn-secundario btn-compacto" onClick={alCerrar}>Cancelar</button>
            <button type="button" className="btn-primario btn-compacto" onClick={() => enviar()} disabled={enviando}>
              {enviando ? 'Enviando…' : 'Enviar enlace'}
            </button>
          </>
        )
      }
    >
      {enviado ? (
        <Mensaje tipo="ok">
          Te enviamos un enlace a <strong className="break-all">{enviado}</strong>
          {actual ? <> y otro a <strong className="break-all">{actual}</strong></> : null}. Abre los dos para confirmar el cambio.
          Vencen en {VIGENCIA_ENLACE}.
        </Mensaje>
      ) : (
        <form className="space-y-4" onSubmit={enviar} noValidate>
          <Campo id="correo-actual" etiqueta="Correo actual" value={actual} readOnly />
          <Campo
            id="nuevo-correo"
            etiqueta="Correo nuevo"
            type="email"
            autoComplete="email"
            inputMode="email"
            maxLength={CORREO_MAX}
            data-autofocus
            value={nuevo}
            error={errorCampo}
            onChange={(e) => setNuevo(e.target.value)}
          />
          {error && <Mensaje tipo="error">{error}</Mensaje>}
        </form>
      )}
    </Modal>
  )
}

// ——— Contraseña ————————————————————————————————————————————————————————————————

function Contrasena({ usuario }: { usuario: User | null }) {
  const notificar = useNotificar()
  const espera = useEspera()
  const [confirmar, setConfirmar] = useState(false)
  const [enviando, setEnviando] = useState(false)
  const [error, setError] = useState('')
  const correo = usuario?.email ?? ''

  const enviar = async () => {
    setEnviando(true)
    setError('')
    const r = await supabase.auth.resetPasswordForEmail(correo, { redirectTo: urlVerificacion() })
    setEnviando(false)
    if (r.error) return setError(mensajeAuth(r.error))
    setConfirmar(false)
    espera.iniciar()
    notificar({ tipo: 'ok', texto: `Te enviamos el enlace a ${correo}. Vence en ${VIGENCIA_ENLACE}.` })
  }

  return (
    <Bloque titulo="Contraseña" detalle="Por seguridad, la contraseña se cambia desde un enlace que enviamos a tu correo.">
      <Fila titulo="••••••••••" detalle="Mínimo 8 caracteres, con mayúsculas, minúsculas y números.">
        <button type="button" className="btn-secundario btn-compacto" onClick={() => setConfirmar(true)} disabled={espera.restante > 0}>
          <Icono nombre="candado" />
          {espera.restante > 0 ? `Enlace enviado (${espera.restante} s)` : 'Cambiar contraseña'}
        </button>
      </Fila>
      <Confirmar
        abierto={confirmar}
        titulo="Cambiar contraseña"
        textoConfirmar="Enviar enlace"
        ocupado={enviando}
        error={error}
        alConfirmar={enviar}
        alCerrar={() => {
          setConfirmar(false)
          setError('')
        }}
      >
        <p>
          Te enviaremos un enlace a <strong className="break-all">{correo}</strong>. Ábrelo en la próxima hora para crear tu
          contraseña nueva. Tu contraseña actual sigue funcionando hasta que la cambies.
        </p>
      </Confirmar>
    </Bloque>
  )
}

// ——— Verificación en dos pasos ———————————————————————————————————————————————————

function DosPasos({ factor, recargar }: { factor?: Factor; recargar: () => Promise<void> }) {
  const [activar, setActivar] = useState(false)
  const [desactivar, setDesactivar] = useState(false)
  return (
    <Bloque
      titulo="Verificación en dos pasos"
      detalle="Además de tu contraseña, al ingresar te pedimos un código de una app como Google Authenticator, Microsoft Authenticator o Authy."
    >
      {factor ? (
        <Fila titulo="App de autenticación" detalle={<>Activa desde el {fecha(factor.created_at)}. <Sello tono="ok">Activa</Sello></>}>
          <button type="button" className="btn-peligro btn-compacto" onClick={() => setDesactivar(true)}>Desactivar</button>
        </Fila>
      ) : (
        <Fila titulo="Sin activar" detalle="Recomendada: protege tu cuenta aunque alguien conozca tu contraseña.">
          <button type="button" className="btn-primario btn-compacto" onClick={() => setActivar(true)}>
            <Icono nombre="escudo" />
            Activar
          </button>
        </Fila>
      )}
      <ActivarMfa abierto={activar} alCerrar={() => setActivar(false)} alTerminar={recargar} />
      {factor && <DesactivarMfa abierto={desactivar} factor={factor} alCerrar={() => setDesactivar(false)} alTerminar={recargar} />}
    </Bloque>
  )
}

type Inscripcion = { id: string; qr: string; secreto: string }

function ActivarMfa({ abierto, alCerrar, alTerminar }: { abierto: boolean; alCerrar: () => void; alTerminar: () => Promise<void> }) {
  const notificar = useNotificar()
  const [inscripcion, setInscripcion] = useState<Inscripcion | null>(null)
  const [codigo, setCodigo] = useState('')
  const [error, setError] = useState('')
  const [enviando, setEnviando] = useState(false)
  const [copiado, setCopiado] = useState(false)

  useEffect(() => {
    if (!abierto) return
    let activo = true
    setInscripcion(null)
    setCodigo('')
    setError('')
    setCopiado(false)
    ;(async () => {
      // Un intento anterior sin terminar se descarta: Supabase no deja dos factores pendientes.
      const lista = await supabase.auth.mfa.listFactors()
      for (const f of lista.data?.all.filter((x) => x.status === 'unverified') ?? []) {
        await supabase.auth.mfa.unenroll({ factorId: f.id })
      }
      const r = await supabase.auth.mfa.enroll({ factorType: 'totp', friendlyName: `Carsystem ${new Date().toISOString().slice(0, 10)}` })
      if (!activo) return
      if (r.error || !r.data) return setError(mensajeAuth(r.error) || 'No pudimos iniciar la configuración.')
      setInscripcion({
        id: r.data.id,
        qr: qrComoImagen(r.data.totp.qr_code),
        secreto: r.data.totp.secret,
      })
    })()
    return () => {
      activo = false
    }
  }, [abierto])

  const verificar = async (e?: FormEvent) => {
    e?.preventDefault()
    if (!inscripcion) return
    setError('')
    if (codigo.length !== 6) return setError('Escribe los 6 dígitos que muestra tu app.')
    setEnviando(true)
    const r = await supabase.auth.mfa.challengeAndVerify({ factorId: inscripcion.id, code: codigo })
    setEnviando(false)
    if (r.error) {
      setCodigo('')
      return setError(mensajeAuth({ ...r.error, code: r.error.code ?? 'mfa_verification_failed' }))
    }
    await alTerminar()
    alCerrar()
    notificar({ tipo: 'ok', texto: 'Verificación en dos pasos activada. La pediremos cada vez que ingreses.' })
  }

  const copiar = async () => {
    if (!inscripcion) return
    try {
      await navigator.clipboard.writeText(inscripcion.secreto)
      setCopiado(true)
    } catch {
      setCopiado(false)
    }
  }

  return (
    <Modal
      abierto={abierto}
      titulo="Activar verificación en dos pasos"
      subtitulo="Tarda un minuto. Necesitas tu celular."
      alCerrar={alCerrar}
      pie={
        <>
          <button type="button" className="btn-secundario btn-compacto" onClick={alCerrar}>Cancelar</button>
          <button type="button" className="btn-primario btn-compacto" onClick={() => verificar()} disabled={!inscripcion || enviando}>
            {enviando ? 'Verificando…' : 'Activar'}
          </button>
        </>
      }
    >
      <form className="space-y-5" onSubmit={verificar} noValidate>
        <ol className="space-y-5 text-sm">
          <li className="flex gap-3">
            <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-grafito text-xs font-bold text-white">1</span>
            <p>Instala una app de autenticación en tu celular, por ejemplo Google Authenticator, Microsoft Authenticator o Authy.</p>
          </li>
          <li className="flex gap-3">
            <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-grafito text-xs font-bold text-white">2</span>
            <div className="min-w-0 flex-1">
              <p>En la app, agrega una cuenta y escanea este código.</p>
              {inscripcion ? (
                <div className="mt-3 flex flex-wrap items-center gap-4">
                  <img src={inscripcion.qr} alt="Código QR para la app de autenticación" className="size-40 rounded-md border border-linea bg-white p-2" />
                  <div className="min-w-0 flex-1">
                    <p className="text-suave">¿No puedes escanear? Escribe esta clave:</p>
                    <p className="mt-1 font-mono text-sm break-all">{inscripcion.secreto}</p>
                    <button type="button" className="btn-secundario btn-compacto mt-2" onClick={copiar}>
                      <Icono nombre={copiado ? 'check' : 'copiar'} />
                      {copiado ? 'Copiada' : 'Copiar clave'}
                    </button>
                  </div>
                </div>
              ) : (
                !error && <p className="mt-3 text-suave">Preparando el código…</p>
              )}
            </div>
          </li>
          <li className="flex gap-3">
            <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-grafito text-xs font-bold text-white">3</span>
            <div className="min-w-0 flex-1 space-y-2">
              <p>Escribe el código de 6 dígitos que aparece en la app.</p>
              <CampoCodigo id="activar-codigo" valor={codigo} alCambiar={setCodigo} />
            </div>
          </li>
        </ol>
        {error && <Mensaje tipo="error">{error}</Mensaje>}
      </form>
    </Modal>
  )
}

function DesactivarMfa({ abierto, factor, alCerrar, alTerminar }: { abierto: boolean; factor: Factor; alCerrar: () => void; alTerminar: () => Promise<void> }) {
  const notificar = useNotificar()
  const [codigo, setCodigo] = useState('')
  const [error, setError] = useState('')
  const [enviando, setEnviando] = useState(false)

  useEffect(() => {
    if (abierto) {
      setCodigo('')
      setError('')
    }
  }, [abierto])

  const desactivar = async (e?: FormEvent) => {
    e?.preventDefault()
    setError('')
    if (codigo.length !== 6) return setError('Escribe los 6 dígitos que muestra tu app.')
    setEnviando(true)
    // Se pide un código actual: quien tome prestada la sesión abierta no puede quitar la protección.
    const v = await supabase.auth.mfa.challengeAndVerify({ factorId: factor.id, code: codigo })
    if (v.error) {
      setEnviando(false)
      setCodigo('')
      return setError(mensajeAuth({ ...v.error, code: v.error.code ?? 'mfa_verification_failed' }))
    }
    const r = await supabase.auth.mfa.unenroll({ factorId: factor.id })
    if (!r.error) await supabase.auth.refreshSession()
    setEnviando(false)
    if (r.error) return setError(mensajeAuth(r.error))
    await alTerminar()
    alCerrar()
    notificar({ tipo: 'info', texto: 'Verificación en dos pasos desactivada. Puedes activarla de nuevo cuando quieras.' })
  }

  return (
    <Modal
      abierto={abierto}
      titulo="Desactivar verificación en dos pasos"
      ancho="sm"
      alCerrar={alCerrar}
      pie={
        <>
          <button type="button" className="btn-secundario btn-compacto" onClick={alCerrar}>Cancelar</button>
          <button type="button" className="btn-peligro btn-compacto" onClick={() => desactivar()} disabled={enviando}>
            {enviando ? 'Desactivando…' : 'Desactivar'}
          </button>
        </>
      }
    >
      <form className="space-y-4 text-sm" onSubmit={desactivar} noValidate>
        <p>Sin este paso, cualquiera que conozca tu contraseña podrá entrar a tu cuenta. Para confirmar, escribe el código actual de tu app.</p>
        <CampoCodigo id="desactivar-codigo" valor={codigo} alCambiar={setCodigo} autoFocus />
        {error && <Mensaje tipo="error">{error}</Mensaje>}
      </form>
    </Modal>
  )
}

// ——— Sesiones ——————————————————————————————————————————————————————————————————

function Sesiones({ usuario }: { usuario: User | null }) {
  const [confirmar, setConfirmar] = useState(false)
  const [ocupado, setOcupado] = useState(false)
  const [error, setError] = useState('')

  const cerrarTodas = async () => {
    setOcupado(true)
    const r = await supabase.auth.signOut({ scope: 'global' })
    setOcupado(false)
    if (r.error) setError(mensajeAuth(r.error))
  }

  return (
    <Bloque titulo="Sesiones" detalle="Si usaste tu cuenta en un equipo ajeno o perdiste tu celular, cierra todas las sesiones.">
      <Fila titulo="Último ingreso" detalle={fecha(usuario?.last_sign_in_at ?? null)}>
        <button type="button" className="btn-secundario btn-compacto" onClick={() => setConfirmar(true)}>
          <Icono nombre="salir" />
          Cerrar todas las sesiones
        </button>
      </Fila>
      <Confirmar
        abierto={confirmar}
        titulo="Cerrar todas las sesiones"
        textoConfirmar="Cerrar sesiones"
        ocupado={ocupado}
        error={error}
        alConfirmar={cerrarTodas}
        alCerrar={() => {
          setConfirmar(false)
          setError('')
        }}
      >
        <p>Se cerrará tu sesión en todos los equipos y navegadores, incluido este. Tendrás que ingresar de nuevo.</p>
      </Confirmar>
    </Bloque>
  )
}

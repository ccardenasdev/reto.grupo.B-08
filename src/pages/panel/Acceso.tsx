import { useEffect, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { CampoClave } from '../../components/formulario'
import { supabase } from '../../lib/supabase'

export function Login() {
  const [correo, setCorreo] = useState('')
  const [clave, setClave] = useState('')
  const [error, setError] = useState('')
  const [cargando, setCargando] = useState(false)

  const entrar = async (e: FormEvent) => {
    e.preventDefault()
    setCargando(true)
    setError('')
    const r = await supabase.auth.signInWithPassword({ email: correo.trim(), password: clave.normalize('NFC') })
    setCargando(false)
    if (r.error) setError('Correo o contraseña incorrectos.')
  }

  return (
    <div className="contenedor max-w-sm">
      <h1 className="text-2xl">Dueño y empleados</h1>
      <p className="mt-1 text-sm text-suave">
        Solo personal autorizado. ¿Eres cliente? <Link to="/cuenta" className="underline">Entra por aquí</Link>
      </p>
      <form className="tarjeta mt-4 space-y-4 p-4" onSubmit={entrar}>
        <div>
          <label className="etiqueta" htmlFor="correo">Correo</label>
          <input id="correo" className="campo" type="email" autoComplete="username" required maxLength={120} value={correo} onChange={(e) => setCorreo(e.target.value)} />
        </div>
        <CampoClave
          id="clave"
          etiqueta="Contraseña"
          autoComplete="current-password"
          required
          maxLength={128}
          value={clave}
          onChange={(e) => setClave(e.target.value)}
          extra={<Link to="/cuenta?vista=recuperar" className="text-sm font-semibold text-senal underline-offset-2 hover:underline">¿Olvidaste tu contraseña?</Link>}
        />
        {error && <p role="alert" className="error-campo">{error}</p>}
        <button className="btn-primario w-full" disabled={cargando}>Entrar</button>
      </form>
    </div>
  )
}

type Enrolamiento = { factorId: string; qr: string; secreto: string }

export function Mfa({ alCompletar }: { alCompletar: () => void }) {
  const [factorId, setFactorId] = useState('')
  const [enrolamiento, setEnrolamiento] = useState<Enrolamiento | null>(null)
  const [codigo, setCodigo] = useState('')
  const [error, setError] = useState('')
  const [listo, setListo] = useState(false)

  useEffect(() => {
    let activo = true
    ;(async () => {
      const { data, error: e } = await supabase.auth.mfa.listFactors()
      if (e || !data) {
        if (activo) setError('No se pudo iniciar la verificación.')
        return
      }
      const verificado = data.totp[0]
      if (verificado) {
        if (activo) {
          setFactorId(verificado.id)
          setListo(true)
        }
        return
      }
      for (const f of data.all.filter((x) => x.status === 'unverified')) {
        await supabase.auth.mfa.unenroll({ factorId: f.id })
      }
      const r = await supabase.auth.mfa.enroll({ factorType: 'totp' })
      if (!activo) return
      if (r.error || !r.data) {
        setError('No se pudo iniciar la configuración de MFA.')
        return
      }
      const qr = r.data.totp.qr_code
      setFactorId(r.data.id)
      setEnrolamiento({
        factorId: r.data.id,
        // Se muestra como imagen: el SVG nunca se inserta en el DOM como marcado.
        qr: qr.startsWith('data:') ? qr : `data:image/svg+xml;utf8,${encodeURIComponent(qr)}`,
        secreto: r.data.totp.secret,
      })
      setListo(true)
    })()
    return () => {
      activo = false
    }
  }, [])

  const verificar = async (e: FormEvent) => {
    e.preventDefault()
    setError('')
    const r = await supabase.auth.mfa.challengeAndVerify({ factorId, code: codigo.trim() })
    if (r.error) {
      setError('Código incorrecto o vencido.')
      return
    }
    alCompletar()
  }

  return (
    <div className="contenedor max-w-sm">
      <h1 className="text-2xl">Verificación en dos pasos</h1>
      {enrolamiento && (
        <div className="tarjeta mt-4 p-4 text-sm">
          <p>Escanea este código con tu app de autenticación. El MFA es obligatorio.</p>
          <img src={enrolamiento.qr} alt="Código QR para configurar MFA" className="mx-auto my-3 size-44" />
          <p className="font-semibold">O escribe esta clave:</p>
          <p className="font-mono break-all">{enrolamiento.secreto}</p>
        </div>
      )}
      <form className="tarjeta mt-4 space-y-4 p-4" onSubmit={verificar}>
        <div>
          <label className="etiqueta" htmlFor="totp">Código de 6 dígitos</label>
          <input id="totp" className="campo" inputMode="numeric" autoComplete="one-time-code" required maxLength={6} value={codigo} onChange={(e) => setCodigo(e.target.value)} />
        </div>
        {error && <p role="alert" className="error-campo">{error}</p>}
        <button className="btn-primario w-full" disabled={!listo}>Verificar</button>
      </form>
      <button className="mt-3 text-sm underline" onClick={() => supabase.auth.signOut()}>Cancelar y salir</button>
    </div>
  )
}

import { useEffect, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { LIMITES, VERSION_AVISO, normalizarTelefono } from '../../supabase/functions/_shared/validacion'
import { Campo, Mensaje, enfocarPrimerError } from '../components/formulario'
import { errorNombre, errorTelefono, errorTipo, type TipoCliente } from '../lib/auth'
import { useCuenta, type RegistroPendiente } from '../lib/cuenta'
import { mensajeError } from '../lib/formato'
import { supabase } from '../lib/supabase'
import Acceso, { Autorizaciones, MarcoAcceso, PasoMfa, SelectorTipo } from './cuenta/Acceso'
import MiCuenta from './cuenta/MiCuenta'

export default function Cuenta() {
  const { session, perfil, cargando, mfaPendiente } = useCuenta()
  if (cargando) return <p className="contenedor text-suave">Cargando tu cuenta…</p>
  if (!session) return <Acceso />
  if (mfaPendiente) return <PasoMfa />
  if (perfil) return <MiCuenta />
  return <SinPerfil />
}

/** Sesión abierta sin perfil de cliente: personal interno o registro sin terminar. */
function SinPerfil() {
  const { session } = useCuenta()
  const [interno, setInterno] = useState<boolean | null>(null)

  useEffect(() => {
    if (!session) return
    void supabase
      .from('user_roles')
      .select('rol')
      .eq('user_id', session.user.id)
      .maybeSingle()
      .then(({ data }) => setInterno(Boolean(data)))
  }, [session])

  if (interno === null) return <p className="contenedor text-suave">Cargando tu cuenta…</p>
  if (interno) {
    return (
      <div className="contenedor max-w-md">
        <div className="tarjeta space-y-4 p-6 sm:p-8">
          <h1 className="text-2xl">Cuenta del personal</h1>
          <p className="text-sm text-suave">Ingresaste con una cuenta del dueño o de un empleado. Tu trabajo está en el panel.</p>
          <Link to="/panel" className="btn-primario w-full">Ir al panel</Link>
          <button type="button" className="btn-secundario w-full" onClick={() => supabase.auth.signOut()}>Salir</button>
        </div>
      </div>
    )
  }
  return <CompletarPerfil />
}

const ORDEN = ['cp-nombre', 'cp-tel', 'cp-tipo-taller', 'cp-autoriza']

function CompletarPerfil() {
  const { session, refrescar } = useCuenta()
  const previo = session?.user.user_metadata?.registro as Partial<RegistroPendiente> | undefined
  const [nombre, setNombre] = useState(previo?.nombre ?? '')
  const [telefono, setTelefono] = useState(previo?.telefono ?? '')
  const [tipo, setTipo] = useState<TipoCliente | ''>(previo?.tipo ?? '')
  const [autoriza, setAutoriza] = useState(false)
  const [marketing, setMarketing] = useState(Boolean(previo?.autoriza_marketing))
  const [intentado, setIntentado] = useState(false)
  const [error, setError] = useState('')
  const [enviando, setEnviando] = useState(false)

  const errores: Record<string, string> = {
    'cp-nombre': errorNombre(nombre),
    'cp-tel': errorTelefono(telefono),
    'cp-tipo-taller': errorTipo(tipo),
    'cp-autoriza': autoriza ? '' : 'Debes autorizar el tratamiento de datos para usar tu cuenta.',
  }
  const ver = (k: string) => (intentado ? errores[k] : '')

  const guardar = async (e: FormEvent) => {
    e.preventDefault()
    setIntentado(true)
    setError('')
    if (Object.values(errores).some(Boolean)) return enfocarPrimerError(ORDEN, errores)
    setEnviando(true)
    const r = await supabase.rpc('cliente_registrar', {
      p: {
        nombre: nombre.trim(), telefono: normalizarTelefono(telefono.trim()), tipo,
        autoriza_datos: true, autoriza_marketing: marketing, version_aviso: VERSION_AVISO,
      },
    })
    if (r.error) {
      setEnviando(false)
      return setError(mensajeError(r.error))
    }
    await supabase.auth.updateUser({ data: { registro: null } })
    setEnviando(false)
    refrescar()
  }

  return (
    <MarcoAcceso>
      <form className="space-y-4" onSubmit={guardar} noValidate>
        <header className="mb-5">
          <h1 className="text-2xl">Completa tu perfil</h1>
          <p className="mt-1 text-sm text-suave">
            Tu correo {session?.user.email ? <strong className="break-all">{session.user.email}</strong> : null} ya está confirmado.
            Faltan estos datos para terminar tu cuenta.
          </p>
        </header>
        <Campo
          id="cp-nombre"
          etiqueta="Nombre completo o del taller"
          autoComplete="name"
          maxLength={LIMITES.nombreMax}
          value={nombre}
          error={ver('cp-nombre')}
          onChange={(e) => setNombre(e.target.value)}
        />
        <Campo
          id="cp-tel"
          etiqueta="Teléfono celular"
          type="tel"
          autoComplete="tel"
          inputMode="tel"
          maxLength={LIMITES.telefonoMaxEntrada}
          value={telefono}
          error={ver('cp-tel')}
          onChange={(e) => setTelefono(e.target.value)}
        />
        <SelectorTipo prefijo="cp" valor={tipo} alCambiar={setTipo} error={ver('cp-tipo-taller')} />
        <Autorizaciones
          prefijo="cp"
          autoriza={autoriza}
          setAutoriza={setAutoriza}
          marketing={marketing}
          setMarketing={setMarketing}
          error={ver('cp-autoriza')}
        />
        {error && <Mensaje tipo="error">{error}</Mensaje>}
        <button className="btn-primario w-full" disabled={enviando}>{enviando ? 'Guardando…' : 'Terminar mi cuenta'}</button>
        <button type="button" className="btn-secundario w-full" onClick={() => supabase.auth.signOut()}>Salir</button>
      </form>
    </MarcoAcceso>
  )
}

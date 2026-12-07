import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import {
  LIMITES, PCT_BIENVENIDA, PCT_MAYORISTA, UMBRAL_MAYORISTA, VERSION_AVISO, normalizarTelefono,
} from '../../../supabase/functions/_shared/validacion'
import { Campo, CampoClave, CampoCodigo, Mensaje, enfocarPrimerError } from '../../components/formulario'
import {
  CORREO_MAX, CORREO_SOPORTE, ESPERA_REENVIO, VIGENCIA_ENLACE, errorClaveNueva, errorConfirmacion, errorCorreo,
  errorNombre, errorTelefono, errorTipo, mensajeAuth, normalizarClave, urlVerificacion, type TipoCliente,
} from '../../lib/auth'
import { useCuenta, type RegistroPendiente } from '../../lib/cuenta'
import { supabase } from '../../lib/supabase'
import { Icono, type NombreIcono } from '../panel/negocio/comun'

type Vista = 'ingresar' | 'registro' | 'recuperar' | 'revisar'

/** Cuenta regresiva para no pedir otro correo antes de tiempo. */
export function useEspera(inicial = 0) {
  const [hasta, setHasta] = useState(() => (inicial ? Date.now() + inicial * 1000 : 0))
  const [ahora, setAhora] = useState(() => Date.now())
  const restante = Math.max(0, Math.ceil((hasta - ahora) / 1000))
  useEffect(() => {
    if (restante <= 0) return
    const t = setTimeout(() => setAhora(Date.now()), 1000)
    return () => clearTimeout(t)
  }, [restante, ahora])
  const iniciar = () => {
    const n = Date.now()
    setAhora(n)
    setHasta(n + ESPERA_REENVIO * 1000)
  }
  return { restante, iniciar }
}

// ——— Marco de las pantallas de acceso ———————————————————————————————————————

function Beneficio({ icono, titulo, children }: { icono: NombreIcono; titulo: string; children: ReactNode }) {
  return (
    <li className="flex gap-3">
      <span className="flex size-9 shrink-0 items-center justify-center rounded-md bg-white/10">
        <Icono nombre={icono} className="size-5" />
      </span>
      <span>
        <span className="block font-semibold">{titulo}</span>
        <span className="block text-white/70">{children}</span>
      </span>
    </li>
  )
}

export function MarcoAcceso({ children }: { children: ReactNode }) {
  return (
    <div className="contenedor max-w-5xl">
      <div className="grid overflow-hidden rounded-xl border border-linea bg-white shadow-sm lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <aside className="hidden flex-col bg-grafito p-8 text-white lg:flex">
          <p className="text-xs font-semibold tracking-widest text-white/60 uppercase">Carsystem Repuestos</p>
          <h2 className="mt-2 text-2xl">Tu cuenta de cliente</h2>
          <p className="mt-2 text-sm text-white/75">Compra más rápido y sigue tus pedidos en un solo lugar.</p>
          <ul className="mt-8 space-y-5 text-sm">
            <Beneficio icono="etiqueta" titulo={`${PCT_BIENVENIDA} % en tu primera compra`}>
              Se aplica solo al hacer tu primer pedido.
            </Beneficio>
            <Beneficio icono="paquete" titulo="Precio mayorista">
              {PCT_MAYORISTA} % menos en pedidos de más de {UMBRAL_MAYORISTA} unidades.
            </Beneficio>
            <Beneficio icono="usuario" titulo="Tus pedidos y tus datos">
              Estado, productos y pago de cada pedido. Corrige tus datos cuando quieras.
            </Beneficio>
            <Beneficio icono="escudo" titulo="Cuenta protegida">
              Datos tratados según la Ley 1581 de 2012 y verificación en dos pasos opcional.
            </Beneficio>
          </ul>
          <p className="mt-auto pt-8 text-xs text-white/60">
            ¿Necesitas ayuda? Escríbenos a <a className="underline" href={`mailto:${CORREO_SOPORTE}`}>{CORREO_SOPORTE}</a>
          </p>
        </aside>
        <section className="p-5 sm:p-8">{children}</section>
      </div>
    </div>
  )
}

function Titulo({ titulo, detalle }: { titulo: string; detalle?: ReactNode }) {
  return (
    <header className="mb-5">
      <h1 className="text-2xl">{titulo}</h1>
      {detalle && <p className="mt-1 text-sm text-suave">{detalle}</p>}
    </header>
  )
}

const claseEnlace = 'font-semibold text-senal underline-offset-2 hover:underline'

// ——— Página ———————————————————————————————————————————————————————————————————

export default function Acceso() {
  const [params, setParams] = useSearchParams()
  const inicial: Vista = params.get('registro') === '1' ? 'registro' : params.get('vista') === 'recuperar' ? 'recuperar' : 'ingresar'
  const [vista, setVistaEstado] = useState<Vista>(inicial)
  const [correo, setCorreo] = useState('')

  const setVista = (v: Vista) => {
    setVistaEstado(v)
    // La URL refleja la pestaña para que recargar o compartir el enlace abra la misma.
    const p = new URLSearchParams(params)
    p.delete('registro')
    p.delete('vista')
    if (v === 'registro') p.set('registro', '1')
    if (v === 'recuperar') p.set('vista', 'recuperar')
    setParams(p, { replace: true })
  }

  const pestana = (v: 'ingresar' | 'registro', texto: string) => (
    <button
      type="button"
      role="tab"
      id={`tab-${v}`}
      aria-selected={vista === v}
      aria-controls={`panel-${v}`}
      className={`flex-1 min-h-11 rounded-md text-sm font-semibold transition-colors ${vista === v ? 'bg-white text-tinta shadow-sm' : 'text-suave hover:text-tinta'}`}
      onClick={() => setVista(v)}
    >
      {texto}
    </button>
  )

  return (
    <MarcoAcceso>
      {params.get('motivo') === 'mayorista' && vista === 'registro' && (
        <div className="mb-4">
          <Mensaje tipo="info">El precio mayorista es para clientes registrados. Crea tu cuenta y actívalo desde el catálogo.</Mensaje>
        </div>
      )}
      {(vista === 'ingresar' || vista === 'registro') && (
        <div role="tablist" aria-label="Acceso" className="mb-6 flex gap-1 rounded-lg bg-papel p-1">
          {pestana('ingresar', 'Ingresar')}
          {pestana('registro', 'Crear cuenta')}
        </div>
      )}
      {vista === 'ingresar' && (
        <div role="tabpanel" id="panel-ingresar" aria-labelledby="tab-ingresar">
          <Ingresar correo={correo} setCorreo={setCorreo} alRecuperar={() => setVista('recuperar')} alRegistrar={() => setVista('registro')} />
        </div>
      )}
      {vista === 'registro' && (
        <div role="tabpanel" id="panel-registro" aria-labelledby="tab-registro">
          <Registro
            correo={correo}
            setCorreo={setCorreo}
            alEnviar={() => setVista('revisar')}
            alIngresar={() => setVista('ingresar')}
            alRecuperar={() => setVista('recuperar')}
          />
        </div>
      )}
      {vista === 'recuperar' && <Recuperar correo={correo} setCorreo={setCorreo} alVolver={() => setVista('ingresar')} />}
      {vista === 'revisar' && <RevisarCorreo correo={correo} alCorregir={() => setVista('registro')} alIngresar={() => setVista('ingresar')} />}
    </MarcoAcceso>
  )
}

// ——— Ingresar ————————————————————————————————————————————————————————————————

function Ingresar({ correo, setCorreo, alRecuperar, alRegistrar }: {
  correo: string
  setCorreo: (v: string) => void
  alRecuperar: () => void
  alRegistrar: () => void
}) {
  const [clave, setClave] = useState('')
  const [errores, setErrores] = useState<Record<string, string>>({})
  const [error, setError] = useState('')
  const [sinConfirmar, setSinConfirmar] = useState(false)
  const [aviso, setAviso] = useState('')
  const [enviando, setEnviando] = useState(false)
  const espera = useEspera()

  const enviar = async (e: FormEvent) => {
    e.preventDefault()
    setError('')
    setAviso('')
    setSinConfirmar(false)
    const errs = { 'ing-correo': errorCorreo(correo), 'ing-clave': clave ? '' : 'Escribe tu contraseña.' }
    setErrores(errs)
    if (Object.values(errs).some(Boolean)) return enfocarPrimerError(['ing-correo', 'ing-clave'], errs)
    setEnviando(true)
    const r = await supabase.auth.signInWithPassword({ email: correo.trim(), password: normalizarClave(clave) })
    setEnviando(false)
    if (r.error) {
      setError(mensajeAuth(r.error))
      setSinConfirmar(r.error.code === 'email_not_confirmed')
    }
    // Con éxito, la cuenta se recarga sola: pide el código de MFA si lo tiene o abre "Mi cuenta".
  }

  const reenviar = async () => {
    setError('')
    const r = await supabase.auth.resend({ type: 'signup', email: correo.trim(), options: { emailRedirectTo: urlVerificacion() } })
    if (r.error) return setError(mensajeAuth(r.error))
    espera.iniciar()
    setSinConfirmar(false)
    setAviso(`Te enviamos un enlace nuevo a ${correo.trim()}. Vence en ${VIGENCIA_ENLACE}.`)
  }

  return (
    <form className="space-y-4" onSubmit={enviar} noValidate>
      <Titulo titulo="Ingresa a tu cuenta" detalle="Usa el correo y la contraseña con los que te registraste." />
      <Campo
        id="ing-correo"
        etiqueta="Correo electrónico"
        type="email"
        autoComplete="email"
        inputMode="email"
        maxLength={CORREO_MAX}
        value={correo}
        error={errores['ing-correo']}
        onChange={(e) => setCorreo(e.target.value)}
      />
      <CampoClave
        id="ing-clave"
        etiqueta="Contraseña"
        autoComplete="current-password"
        maxLength={128}
        value={clave}
        error={errores['ing-clave']}
        onChange={(e) => setClave(e.target.value)}
        extra={<button type="button" className={`text-sm ${claseEnlace}`} onClick={alRecuperar}>¿Olvidaste tu contraseña?</button>}
      />
      {error && (
        <Mensaje tipo="error">
          <p>{error}</p>
          {sinConfirmar && (
            <button type="button" className="mt-2 font-semibold underline" onClick={reenviar} disabled={espera.restante > 0}>
              {espera.restante > 0 ? `Reenviar en ${espera.restante} s` : 'Reenviar enlace de confirmación'}
            </button>
          )}
        </Mensaje>
      )}
      {aviso && <Mensaje tipo="info">{aviso}</Mensaje>}
      <button className="btn-primario w-full" disabled={enviando}>{enviando ? 'Ingresando…' : 'Ingresar'}</button>
      <p className="text-center text-sm text-suave">
        ¿No tienes cuenta? <button type="button" className={claseEnlace} onClick={alRegistrar}>Crea una gratis</button>
      </p>
      <p className="border-t border-linea pt-4 text-center text-xs text-suave">
        ¿Eres el dueño o trabajas en Carsystem? <Link to="/panel" className={claseEnlace}>Entra al panel</Link>
      </p>
    </form>
  )
}

// ——— Registro ————————————————————————————————————————————————————————————————

const TIPOS: { valor: TipoCliente; titulo: string; texto: string }[] = [
  { valor: 'taller', titulo: 'Taller', texto: 'Compro repuestos para reparar vehículos de clientes.' },
  { valor: 'particular', titulo: 'Particular', texto: 'Compro para mi propio vehículo.' },
]

export function SelectorTipo({ valor, alCambiar, error, prefijo }: {
  valor: string
  alCambiar: (v: TipoCliente) => void
  error?: string
  prefijo: string
}) {
  return (
    <fieldset aria-describedby={error ? `${prefijo}-tipo-error` : undefined}>
      <legend className="etiqueta">Tipo de cliente</legend>
      <div className="grid gap-2 sm:grid-cols-2">
        {TIPOS.map((t) => (
          <label
            key={t.valor}
            className={`flex cursor-pointer gap-3 rounded-md border p-3 transition-colors has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-senal ${
              valor === t.valor ? 'border-senal bg-senal/5' : error ? 'border-peligro' : 'border-linea hover:border-grafito'
            }`}
          >
            <input
              type="radio"
              name={`${prefijo}-tipo`}
              id={`${prefijo}-tipo-${t.valor}`}
              value={t.valor}
              className="mt-0.5 size-4 shrink-0 accent-senal"
              checked={valor === t.valor}
              onChange={() => alCambiar(t.valor)}
            />
            <span>
              <span className="block text-sm font-semibold">{t.titulo}</span>
              <span className="block text-xs text-suave">{t.texto}</span>
            </span>
          </label>
        ))}
      </div>
      {error && <p id={`${prefijo}-tipo-error`} className="error-campo">{error}</p>}
    </fieldset>
  )
}

export function Autorizaciones({ autoriza, setAutoriza, marketing, setMarketing, error, prefijo }: {
  autoriza: boolean
  setAutoriza: (v: boolean) => void
  marketing: boolean
  setMarketing: (v: boolean) => void
  error?: string
  prefijo: string
}) {
  return (
    <div className="space-y-3 rounded-md bg-papel p-3 text-sm">
      <label className="flex gap-3">
        <input
          id={`${prefijo}-autoriza`}
          type="checkbox"
          className="mt-0.5 size-5 shrink-0 accent-senal"
          checked={autoriza}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${prefijo}-autoriza-error` : undefined}
          onChange={(e) => setAutoriza(e.target.checked)}
        />
        <span>
          Autorizo el tratamiento de mis datos personales (Ley 1581 de 2012) según el{' '}
          <Link to="/privacidad" target="_blank" className="underline">aviso de privacidad</Link>. <strong>Obligatorio.</strong>
        </span>
      </label>
      {error && <p id={`${prefijo}-autoriza-error`} className="error-campo">{error}</p>}
      <label className="flex gap-3">
        <input type="checkbox" className="mt-0.5 size-5 shrink-0 accent-senal" checked={marketing} onChange={(e) => setMarketing(e.target.checked)} />
        <span>Quiero recibir promociones y novedades. Opcional; puedes cambiarlo en tu cuenta.</span>
      </label>
    </div>
  )
}

const ORDEN_REGISTRO = ['reg-nombre', 'reg-tel', 'reg-tipo-taller', 'reg-correo', 'reg-clave', 'reg-confirmar', 'reg-autoriza']

function Registro({ correo, setCorreo, alEnviar, alIngresar, alRecuperar }: {
  correo: string
  setCorreo: (v: string) => void
  alEnviar: () => void
  alIngresar: () => void
  alRecuperar: () => void
}) {
  const [nombre, setNombre] = useState('')
  const [telefono, setTelefono] = useState('')
  const [tipo, setTipo] = useState<TipoCliente | ''>('')
  const [clave, setClave] = useState('')
  const [confirmacion, setConfirmacion] = useState('')
  const [autoriza, setAutoriza] = useState(false)
  const [marketing, setMarketing] = useState(false)
  const [tocados, setTocados] = useState<Record<string, boolean>>({})
  const [intentado, setIntentado] = useState(false)
  const [error, setError] = useState('')
  const [yaExiste, setYaExiste] = useState(false)
  const [enviando, setEnviando] = useState(false)

  const todos: Record<string, string> = {
    'reg-nombre': errorNombre(nombre),
    'reg-tel': errorTelefono(telefono),
    'reg-tipo-taller': errorTipo(tipo),
    'reg-correo': errorCorreo(correo),
    'reg-clave': errorClaveNueva(clave),
    'reg-confirmar': errorConfirmacion(clave, confirmacion),
    'reg-autoriza': autoriza ? '' : 'Debes autorizar el tratamiento de datos para crear la cuenta.',
  }
  const visible = (k: string) => (intentado || tocados[k] ? todos[k] : '')
  const tocar = (k: string) => () => setTocados((t) => ({ ...t, [k]: true }))

  const enviar = async (e: FormEvent) => {
    e.preventDefault()
    setIntentado(true)
    setError('')
    setYaExiste(false)
    if (Object.values(todos).some(Boolean)) return enfocarPrimerError(ORDEN_REGISTRO, todos)
    const registro: RegistroPendiente = {
      nombre: nombre.trim(),
      telefono: normalizarTelefono(telefono.trim()),
      tipo: tipo as TipoCliente,
      autoriza_marketing: marketing,
      version_aviso: VERSION_AVISO,
    }
    setEnviando(true)
    const r = await supabase.auth.signUp({
      email: correo.trim(),
      password: normalizarClave(clave),
      options: { emailRedirectTo: urlVerificacion(), data: { registro } },
    })
    setEnviando(false)
    if (r.error) {
      setError(mensajeAuth(r.error))
      setYaExiste(r.error.code === 'user_already_exists' || r.error.code === 'email_exists')
      return
    }
    // Sin sesión: falta confirmar el correo. Con sesión (confirmación apagada) la cuenta se abre sola.
    if (!r.data.session) alEnviar()
  }

  return (
    <form className="space-y-5" onSubmit={enviar} noValidate>
      <Titulo titulo="Crea tu cuenta" detalle={`Gratis. Recibes ${PCT_BIENVENIDA} % de descuento en tu primera compra.`} />
      <section className="space-y-4" aria-labelledby="reg-sec-datos">
        <h2 id="reg-sec-datos" className="text-xs font-semibold tracking-widest text-suave uppercase">Tus datos</h2>
        <Campo
          id="reg-nombre"
          etiqueta="Nombre completo o del taller"
          autoComplete="name"
          maxLength={LIMITES.nombreMax}
          value={nombre}
          error={visible('reg-nombre')}
          onBlur={tocar('reg-nombre')}
          onChange={(e) => setNombre(e.target.value)}
        />
        <Campo
          id="reg-tel"
          etiqueta="Teléfono celular"
          type="tel"
          autoComplete="tel"
          inputMode="tel"
          maxLength={LIMITES.telefonoMaxEntrada}
          value={telefono}
          ayuda="Lo usamos para coordinar tus pedidos. Ejemplo: 300 123 4567."
          error={visible('reg-tel')}
          onBlur={tocar('reg-tel')}
          onChange={(e) => setTelefono(e.target.value)}
        />
        <SelectorTipo prefijo="reg" valor={tipo} alCambiar={setTipo} error={visible('reg-tipo-taller')} />
      </section>
      <section className="space-y-4" aria-labelledby="reg-sec-acceso">
        <h2 id="reg-sec-acceso" className="text-xs font-semibold tracking-widest text-suave uppercase">Datos de acceso</h2>
        <Campo
          id="reg-correo"
          etiqueta="Correo electrónico"
          type="email"
          autoComplete="email"
          inputMode="email"
          maxLength={CORREO_MAX}
          value={correo}
          ayuda="Te enviaremos un enlace para confirmarlo."
          error={visible('reg-correo')}
          onBlur={tocar('reg-correo')}
          onChange={(e) => setCorreo(e.target.value)}
        />
        <CampoClave
          id="reg-clave"
          etiqueta="Contraseña"
          autoComplete="new-password"
          maxLength={128}
          requisitos
          value={clave}
          error={visible('reg-clave')}
          onBlur={tocar('reg-clave')}
          onChange={(e) => setClave(e.target.value)}
        />
        <CampoClave
          id="reg-confirmar"
          etiqueta="Confirma la contraseña"
          autoComplete="new-password"
          maxLength={128}
          value={confirmacion}
          error={visible('reg-confirmar')}
          ayuda={confirmacion && !todos['reg-confirmar'] ? '✓ Las contraseñas coinciden.' : undefined}
          onBlur={tocar('reg-confirmar')}
          onChange={(e) => setConfirmacion(e.target.value)}
        />
      </section>
      <Autorizaciones
        prefijo="reg"
        autoriza={autoriza}
        setAutoriza={(v) => {
          setAutoriza(v)
          setTocados((t) => ({ ...t, 'reg-autoriza': true }))
        }}
        marketing={marketing}
        setMarketing={setMarketing}
        error={visible('reg-autoriza')}
      />
      {error && (
        <Mensaje tipo="error">
          <p>{error}</p>
          {yaExiste && (
            <p className="mt-1">
              <button type="button" className="font-semibold underline" onClick={alIngresar}>Ingresar</button>
              {' · '}
              <button type="button" className="font-semibold underline" onClick={alRecuperar}>Recuperar contraseña</button>
            </p>
          )}
        </Mensaje>
      )}
      <button className="btn-primario w-full" disabled={enviando}>{enviando ? 'Creando cuenta…' : 'Crear cuenta'}</button>
      <p className="text-center text-sm text-suave">
        ¿Ya tienes cuenta? <button type="button" className={claseEnlace} onClick={alIngresar}>Ingresa</button>
      </p>
    </form>
  )
}

// ——— Revisar el correo ———————————————————————————————————————————————————————

function RevisarCorreo({ correo, alCorregir, alIngresar }: { correo: string; alCorregir: () => void; alIngresar: () => void }) {
  const espera = useEspera(ESPERA_REENVIO)
  const [error, setError] = useState('')
  const [aviso, setAviso] = useState('')

  const reenviar = async () => {
    setError('')
    setAviso('')
    const r = await supabase.auth.resend({ type: 'signup', email: correo.trim(), options: { emailRedirectTo: urlVerificacion() } })
    if (r.error) return setError(mensajeAuth(r.error))
    espera.iniciar()
    setAviso('Listo, te enviamos el enlace otra vez.')
  }

  return (
    <div className="space-y-5">
      <span className="flex size-12 items-center justify-center rounded-full bg-asesor-fondo text-asesor">
        <Icono nombre="correo" className="size-6" />
      </span>
      <Titulo titulo="Revisa tu correo" />
      <div className="space-y-2 text-sm">
        <p>
          Enviamos un enlace de confirmación a <strong className="break-all">{correo.trim()}</strong>. Ábrelo para activar
          tu cuenta; puedes hacerlo desde este u otro dispositivo.
        </p>
        <p className="text-suave">
          El enlace vence en {VIGENCIA_ENLACE}. Si no lo ves en unos minutos, revisa la carpeta de correo no deseado.
          Llega desde {CORREO_SOPORTE}.
        </p>
      </div>
      {error && <Mensaje tipo="error">{error}</Mensaje>}
      {aviso && <Mensaje tipo="ok">{aviso}</Mensaje>}
      <div className="flex flex-col gap-2 sm:flex-row">
        <button type="button" className="btn-secundario flex-1" onClick={reenviar} disabled={espera.restante > 0}>
          {espera.restante > 0 ? `Reenviar en ${espera.restante} s` : 'Reenviar correo'}
        </button>
        <button type="button" className="btn-primario flex-1" onClick={alIngresar}>Ya lo confirmé, ingresar</button>
      </div>
      <p className="text-center text-sm text-suave">
        ¿Escribiste mal el correo? <button type="button" className={claseEnlace} onClick={alCorregir}>Corrígelo</button>
      </p>
    </div>
  )
}

// ——— Recuperar la contraseña —————————————————————————————————————————————————————

export function Recuperar({ correo, setCorreo, alVolver }: { correo: string; setCorreo: (v: string) => void; alVolver: () => void }) {
  const [error, setError] = useState('')
  const [errorCampo, setErrorCampo] = useState('')
  const [enviado, setEnviado] = useState('')
  const [enviando, setEnviando] = useState(false)
  const espera = useEspera()

  const enviar = async (e: FormEvent) => {
    e.preventDefault()
    setError('')
    const err = errorCorreo(correo)
    setErrorCampo(err)
    if (err) return document.getElementById('rec-correo')?.focus()
    setEnviando(true)
    const r = await supabase.auth.resetPasswordForEmail(correo.trim(), { redirectTo: urlVerificacion() })
    setEnviando(false)
    // Supabase responde igual exista o no la cuenta, y el mensaje tampoco lo dice:
    // así nadie averigua qué correos están registrados.
    if (r.error) return setError(mensajeAuth(r.error))
    espera.iniciar()
    setEnviado(correo.trim())
  }

  return (
    <form className="space-y-4" onSubmit={enviar} noValidate>
      <Titulo
        titulo="Recupera tu contraseña"
        detalle="Escribe el correo de tu cuenta y te enviaremos un enlace para crear una contraseña nueva."
      />
      <Campo
        id="rec-correo"
        etiqueta="Correo electrónico"
        type="email"
        autoComplete="email"
        inputMode="email"
        maxLength={CORREO_MAX}
        value={correo}
        error={errorCampo}
        onChange={(e) => setCorreo(e.target.value)}
      />
      {error && <Mensaje tipo="error">{error}</Mensaje>}
      {enviado && (
        <Mensaje tipo="ok">
          Si existe una cuenta con <strong className="break-all">{enviado}</strong>, te enviamos un enlace para crear una
          contraseña nueva. Vence en {VIGENCIA_ENLACE}; revisa también el correo no deseado.
        </Mensaje>
      )}
      <button className="btn-primario w-full" disabled={enviando || espera.restante > 0}>
        {enviando ? 'Enviando…' : espera.restante > 0 ? `Puedes pedir otro en ${espera.restante} s` : enviado ? 'Enviar otro enlace' : 'Enviar enlace'}
      </button>
      <p className="text-center text-sm">
        <button type="button" className={claseEnlace} onClick={alVolver}>Volver a ingresar</button>
      </p>
    </form>
  )
}

// ——— Segundo paso (MFA) al ingresar ————————————————————————————————————————————

export function PasoMfa() {
  const { refrescar } = useCuenta()
  const [codigo, setCodigo] = useState('')
  const [error, setError] = useState('')
  const [enviando, setEnviando] = useState(false)

  const verificar = async (e: FormEvent) => {
    e.preventDefault()
    setError('')
    if (codigo.length !== 6) return setError('Escribe los 6 dígitos que muestra tu app.')
    setEnviando(true)
    const f = await supabase.auth.mfa.listFactors()
    const factor = f.data?.totp.find((x) => x.status === 'verified')
    if (!factor) {
      setEnviando(false)
      return setError(mensajeAuth({ code: 'mfa_factor_not_found' }))
    }
    const r = await supabase.auth.mfa.challengeAndVerify({ factorId: factor.id, code: codigo })
    setEnviando(false)
    if (r.error) {
      setCodigo('')
      return setError(mensajeAuth({ ...r.error, code: r.error.code ?? 'mfa_verification_failed' }))
    }
    refrescar()
  }

  return (
    <div className="contenedor max-w-md">
      <form className="tarjeta space-y-4 p-6 sm:p-8" onSubmit={verificar} noValidate>
        <span className="flex size-12 items-center justify-center rounded-full bg-ok-fondo text-ok">
          <Icono nombre="escudo" className="size-6" />
        </span>
        <Titulo titulo="Verificación en dos pasos" detalle="Abre tu app de autenticación y escribe el código de 6 dígitos de Carsystem." />
        <CampoCodigo id="mfa-codigo" valor={codigo} alCambiar={setCodigo} autoFocus />
        {error && <Mensaje tipo="error">{error}</Mensaje>}
        <button className="btn-primario w-full" disabled={enviando}>{enviando ? 'Verificando…' : 'Verificar'}</button>
        <button type="button" className="btn-secundario w-full" onClick={() => supabase.auth.signOut()}>Salir</button>
        <p className="border-t border-linea pt-4 text-xs text-suave">
          ¿Perdiste el acceso a tu app? Escríbenos desde el correo de tu cuenta a{' '}
          <a className="underline" href={`mailto:${CORREO_SOPORTE}`}>{CORREO_SOPORTE}</a>.
        </p>
      </form>
    </div>
  )
}

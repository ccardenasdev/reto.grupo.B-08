import { useEffect, useState, type FormEvent } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { LIMITES, PCT_BIENVENIDA, VERSION_AVISO, normalizarTelefono } from '../../supabase/functions/_shared/validacion'
import { useCuenta } from '../lib/cuenta'
import { ESTADOS, cop, fecha } from '../lib/formato'
import { supabase } from '../lib/supabase'

type Pedido = {
  codigo: string; estado: string; recibida_at: string; total_cop: number
  metodo_pago: string | null; estado_pago: string; descuento_auto_tipo: string | null
  items: { producto: string; cantidad: number }[]
}

const PAGOS: Record<string, string> = {
  al_entregar: 'Contra entrega',
  pendiente: 'Pago simulado pendiente',
  aprobado_simulado: 'Pago simulado aprobado',
  rechazado_simulado: 'Pago simulado rechazado',
  no_aplica: 'Por definir con el asesor',
}

function MiCuenta() {
  const { perfil } = useCuenta()
  const [pedidos, setPedidos] = useState<Pedido[]>([])
  const [error, setError] = useState(false)

  useEffect(() => {
    supabase.rpc('cliente_mis_pedidos').then(({ data, error: e }) => {
      if (e) setError(true)
      else setPedidos((data ?? []) as Pedido[])
    })
  }, [])

  return (
    <div className="contenedor max-w-2xl">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl break-words">Hola, {perfil?.nombre}</h1>
        <button className="btn-secundario" onClick={() => supabase.auth.signOut()}>Salir</button>
      </div>
      {perfil && !perfil.bienvenida_usada && (
        <p className="mt-3 rounded-md bg-ok-fondo p-3 text-ok">
          Tienes {PCT_BIENVENIDA} % de descuento en tu primera compra. Se aplica solo al hacer tu pedido.
        </p>
      )}
      <h2 className="mt-5 text-lg">Mis pedidos</h2>
      {error && <p role="alert" className="mt-2 rounded-md bg-peligro-fondo p-3 text-peligro">No pudimos cargar tus pedidos.</p>}
      {!error && pedidos.length === 0 && (
        <p className="mt-2 text-suave">Aún no tienes pedidos. <Link className="underline" to="/">Ir al catálogo</Link></p>
      )}
      <ul className="mt-2 space-y-3">
        {pedidos.map((p) => (
          <li key={p.codigo} className="tarjeta p-4">
            <p className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-mono font-semibold">{p.codigo}</span>
              <span className="sello bg-papel">{ESTADOS[p.estado]}</span>
            </p>
            <p className="text-sm text-suave">{fecha(p.recibida_at)} · {PAGOS[p.estado_pago]}</p>
            <ul className="mt-2 text-sm">
              {p.items.map((i) => <li key={i.producto}>{i.producto} × {i.cantidad}</li>)}
            </ul>
            <p className="mt-2 font-bold">{cop(p.total_cop)}</p>
            {p.descuento_auto_tipo && <p className="text-sm text-ok">Con descuento {p.descuento_auto_tipo === 'mayorista' ? 'mayorista' : 'de bienvenida'}</p>}
          </li>
        ))}
      </ul>
    </div>
  )
}

function Formulario() {
  const [params] = useSearchParams()
  const { refrescar } = useCuenta()
  const [registro, setRegistro] = useState(params.get('registro') === '1')
  const [correo, setCorreo] = useState('')
  const [clave, setClave] = useState('')
  const [nombre, setNombre] = useState('')
  const [telefono, setTelefono] = useState('')
  const [tipo, setTipo] = useState('')
  const [autoriza, setAutoriza] = useState(false)
  const [marketing, setMarketing] = useState(false)
  const [error, setError] = useState('')
  const [aviso, setAviso] = useState('')
  const [cargando, setCargando] = useState(false)

  const ingresar = async () => {
    const r = await supabase.auth.signInWithPassword({ email: correo.trim(), password: clave.normalize('NFC') })
    if (r.error) setError('Correo o contraseña incorrectos.')
  }

  const registrar = async () => {
    const tel = normalizarTelefono(telefono)
    if (nombre.trim().length < LIMITES.nombreMin) return setError('Escribe tu nombre.')
    if (!/^\+?[0-9]{7,15}$/.test(tel)) return setError('Escribe un teléfono válido, solo con números.')
    if (!tipo) return setError('Selecciona el tipo de cliente.')
    if (clave.length < 8) return setError('La contraseña debe tener al menos 8 caracteres.')
    if (!autoriza) return setError('Debes autorizar el tratamiento de datos para crear la cuenta.')

    const r = await supabase.auth.signUp({ email: correo.trim(), password: clave.normalize('NFC') })
    if (r.error) return setError('No pudimos crear la cuenta. Revisa el correo o intenta con otro.')
    if (!r.data.session) return setAviso('Revisa tu correo para confirmar la cuenta y vuelve a ingresar.')

    const perfil = await supabase.rpc('cliente_registrar', {
      p: { nombre: nombre.trim(), telefono: tel, tipo, autoriza_datos: true, autoriza_marketing: marketing, version_aviso: VERSION_AVISO },
    })
    if (perfil.error) return setError('No pudimos guardar tu perfil. Inténtalo de nuevo.')
    refrescar()
  }

  const enviar = async (e: FormEvent) => {
    e.preventDefault()
    setError('')
    setAviso('')
    setCargando(true)
    await (registro ? registrar() : ingresar())
    setCargando(false)
  }

  const claseTab = (activo: boolean) =>
    `flex-1 min-h-11 border-b-2 text-sm font-semibold ${activo ? 'border-senal text-tinta' : 'border-linea text-suave'}`

  return (
    <div className="contenedor max-w-sm">
      <h1 className="text-2xl">Cuenta de cliente</h1>
      {params.get('motivo') === 'mayorista' && (
        <p className="mt-2 rounded-md bg-asesor-fondo p-3 text-sm text-asesor">El precio mayorista es para clientes registrados.</p>
      )}
      <div className="mt-3 flex" role="tablist">
        <button type="button" role="tab" aria-selected={!registro} className={claseTab(!registro)} onClick={() => setRegistro(false)}>Ingresar</button>
        <button type="button" role="tab" aria-selected={registro} className={claseTab(registro)} onClick={() => setRegistro(true)}>Registrarme</button>
      </div>
      {registro && <p className="mt-3 text-sm font-semibold text-ok">Al registrarte recibes {PCT_BIENVENIDA} % en tu primera compra.</p>}
      <form className="tarjeta mt-3 space-y-4 p-4" onSubmit={enviar} noValidate>
        {registro && (
          <>
            <div>
              <label className="etiqueta" htmlFor="c-nombre">Nombre</label>
              <input id="c-nombre" className="campo" autoComplete="name" maxLength={LIMITES.nombreMax} value={nombre} onChange={(e) => setNombre(e.target.value)} />
            </div>
            <div>
              <label className="etiqueta" htmlFor="c-tel">Teléfono</label>
              <input id="c-tel" className="campo" type="tel" autoComplete="tel" maxLength={LIMITES.telefonoMaxEntrada} value={telefono} onChange={(e) => setTelefono(e.target.value)} />
            </div>
            <div>
              <label className="etiqueta" htmlFor="c-tipo">Tipo de cliente</label>
              <select id="c-tipo" className="campo" value={tipo} onChange={(e) => setTipo(e.target.value)}>
                <option value="">Selecciona…</option>
                <option value="taller">Taller</option>
                <option value="particular">Particular</option>
              </select>
            </div>
          </>
        )}
        <div>
          <label className="etiqueta" htmlFor="c-correo">Correo</label>
          <input id="c-correo" className="campo" type="email" autoComplete="username" maxLength={120} value={correo} onChange={(e) => setCorreo(e.target.value)} />
        </div>
        <div>
          <label className="etiqueta" htmlFor="c-clave">Contraseña</label>
          <input id="c-clave" className="campo" type="password" autoComplete={registro ? 'new-password' : 'current-password'} maxLength={128} value={clave} onChange={(e) => setClave(e.target.value)} />
        </div>
        {registro && (
          <div className="space-y-3 text-sm">
            <label className="flex gap-3">
              <input type="checkbox" className="mt-0.5 size-5 shrink-0 accent-senal" checked={autoriza} onChange={(e) => setAutoriza(e.target.checked)} />
              <span>Autorizo el tratamiento de mis datos (Ley 1581 de 2012) según el <Link to="/privacidad" target="_blank" className="underline">aviso de privacidad</Link>. <strong>Obligatorio.</strong></span>
            </label>
            <label className="flex gap-3">
              <input type="checkbox" className="mt-0.5 size-5 shrink-0 accent-senal" checked={marketing} onChange={(e) => setMarketing(e.target.checked)} />
              <span>Quiero recibir promociones. Opcional.</span>
            </label>
          </div>
        )}
        {error && <p role="alert" className="error-campo">{error}</p>}
        {aviso && <p role="status" className="text-sm text-asesor">{aviso}</p>}
        <button className="btn-primario w-full" disabled={cargando}>{registro ? 'Crear cuenta' : 'Ingresar'}</button>
      </form>
      <p className="mt-4 text-center text-sm">
        ¿Eres el dueño o trabajas aquí? <Link to="/panel" className="font-semibold underline">Entra por aquí</Link>
      </p>
    </div>
  )
}

export default function Cuenta() {
  const { session, perfil, cargando } = useCuenta()
  if (cargando) return <p className="contenedor">Cargando…</p>
  if (session && perfil) return <MiCuenta />
  if (session) {
    return (
      <div className="contenedor max-w-sm">
        <p>Estás con una cuenta interna. Ve al <Link to="/panel" className="underline">panel</Link>.</p>
      </div>
    )
  }
  return <Formulario />
}

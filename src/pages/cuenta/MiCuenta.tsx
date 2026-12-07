import type { Factor, User } from '@supabase/supabase-js'
import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { LIMITES, PCT_BIENVENIDA, normalizarTelefono } from '../../../supabase/functions/_shared/validacion'
import { Campo, Mensaje, enfocarPrimerError } from '../../components/formulario'
import { CORREO_SOPORTE, errorNombre, errorTelefono, errorTipo, iniciales, type TipoCliente } from '../../lib/auth'
import { useCuenta, type Perfil } from '../../lib/cuenta'
import { ESTADOS, cop, fecha, mensajeError } from '../../lib/formato'
import { NOMBRE_METODO } from '../../lib/negocio/pasarela'
import { supabase } from '../../lib/supabase'
import { Icono, ProveedorNotificaciones, Sello, useNotificar, type NombreIcono, type Tono } from '../panel/negocio/comun'
import { SelectorTipo } from './Acceso'
import { Bloque } from './Bloque'
import Seguridad from './Seguridad'

export type Pedido = {
  codigo: string
  estado: string
  recibida_at: string
  subtotal_cop?: number
  descuento_cop?: number
  total_cop: number
  metodo_pago: string | null
  estado_pago: string
  pago_metodo?: string | null
  descuento_auto_tipo: string | null
  items: { producto: string; cantidad: number }[]
}

const PAGOS: Record<string, { texto: string; tono: Tono }> = {
  al_entregar: { texto: 'Contra entrega', tono: 'neutro' },
  pendiente: { texto: 'Pago en línea pendiente', tono: 'aviso' },
  aprobado_simulado: { texto: 'Pagado en línea', tono: 'ok' },
  rechazado_simulado: { texto: 'Pago rechazado', tono: 'peligro' },
  no_aplica: { texto: 'Pago por definir con el asesor', tono: 'neutro' },
}

const TONO_ESTADO: Record<string, Tono> = {
  recibida: 'asesor', en_revision: 'asesor', precio_enviado: 'aviso', aprobada: 'ok',
  alistada: 'ok', en_ruta: 'ok', entregada: 'ok', perdida: 'peligro',
}

const SECCIONES = [
  { id: 'resumen', texto: 'Resumen', icono: 'usuario' },
  { id: 'pedidos', texto: 'Mis pedidos', icono: 'paquete' },
  { id: 'datos', texto: 'Mis datos', icono: 'etiqueta' },
  { id: 'seguridad', texto: 'Seguridad', icono: 'escudo' },
] as const satisfies readonly { id: string; texto: string; icono: NombreIcono }[]
type Seccion = (typeof SECCIONES)[number]['id']

const mesAnio = (iso?: string | null) =>
  iso ? new Intl.DateTimeFormat('es-CO', { month: 'long', year: 'numeric' }).format(new Date(iso)) : '—'

export const NOMBRE_TIPO: Record<string, string> = { taller: 'Taller', particular: 'Particular' }

export default function MiCuenta() {
  return (
    <ProveedorNotificaciones>
      <Contenido />
    </ProveedorNotificaciones>
  )
}

function Contenido() {
  const { perfil, session } = useCuenta()
  const [params, setParams] = useSearchParams()
  const actual = params.get('seccion') as Seccion | null
  const seccion: Seccion = actual && SECCIONES.some((s) => s.id === actual) ? actual : 'resumen'
  const irA = (s: Seccion) => {
    const p = new URLSearchParams(params)
    if (s === 'resumen') p.delete('seccion')
    else p.set('seccion', s)
    setParams(p)
  }

  const [usuario, setUsuario] = useState<User | null>(session?.user ?? null)
  const [factores, setFactores] = useState<Factor[]>([])
  const [pedidos, setPedidos] = useState<Pedido[] | null>(null)
  const [errorPedidos, setErrorPedidos] = useState(false)

  // El usuario y los factores se leen del servidor, no de la sesión guardada, para ver cambios recientes.
  const recargarSeguridad = useCallback(async () => {
    const [u, f] = await Promise.all([supabase.auth.getUser(), supabase.auth.mfa.listFactors()])
    if (u.data.user) setUsuario(u.data.user)
    setFactores(f.data?.all ?? [])
  }, [])

  useEffect(() => {
    void recargarSeguridad()
    supabase.rpc('cliente_mis_pedidos').then(({ data, error }) => {
      if (error) setErrorPedidos(true)
      else setPedidos((data ?? []) as Pedido[])
    })
  }, [recargarSeguridad])

  // En el celular las secciones se desplazan de lado: la activa siempre queda a la vista.
  const navRef = useRef<HTMLElement>(null)
  useEffect(() => {
    const nav = navRef.current
    const activo = nav?.querySelector<HTMLElement>('[aria-current="page"]')
    if (!nav || !activo || nav.scrollWidth <= nav.clientWidth) return
    const desde = activo.getBoundingClientRect().left - nav.getBoundingClientRect().left
    nav.scrollLeft += desde - (nav.clientWidth - activo.offsetWidth) / 2
  }, [seccion])

  if (!perfil) return null
  const mfaActivo = factores.some((f) => f.factor_type === 'totp' && f.status === 'verified')
  const correo = usuario?.email ?? ''

  return (
    <div className="contenedor max-w-5xl space-y-5">
      <header className="tarjeta flex flex-wrap items-center gap-4 p-5">
        <span aria-hidden="true" className="flex size-14 shrink-0 items-center justify-center rounded-full bg-grafito text-lg font-bold text-white">
          {iniciales(perfil.nombre)}
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-xs font-semibold tracking-widest text-suave uppercase">Mi cuenta</p>
          <h1 className="text-2xl break-words">{perfil.nombre}</h1>
          <p className="text-sm break-all text-suave">{correo}</p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            <Sello tono="asesor">{NOMBRE_TIPO[perfil.tipo]}</Sello>
            {mfaActivo ? <Sello tono="ok">Verificación en dos pasos activa</Sello> : <Sello tono="aviso">Sin verificación en dos pasos</Sello>}
            <Sello>Cliente desde {mesAnio(perfil.creado_at ?? usuario?.created_at)}</Sello>
          </div>
        </div>
        <button type="button" className="btn-secundario" onClick={() => supabase.auth.signOut()}>
          <Icono nombre="salir" />
          Salir
        </button>
      </header>

      <div className="grid gap-5 lg:grid-cols-[13rem_minmax(0,1fr)]">
        <nav ref={navRef} aria-label="Secciones de mi cuenta" className="-mx-4 overflow-x-auto px-4 lg:mx-0 lg:px-0">
          <ul className="flex gap-1 lg:flex-col">
            {SECCIONES.map((s) => (
              <li key={s.id}>
                <button
                  type="button"
                  aria-current={seccion === s.id ? 'page' : undefined}
                  onClick={() => irA(s.id)}
                  className={`flex min-h-11 w-full items-center gap-2.5 rounded-md px-3 text-sm font-semibold whitespace-nowrap transition-colors ${
                    seccion === s.id ? 'bg-grafito text-white' : 'text-grafito hover:bg-white'
                  }`}
                >
                  <Icono nombre={s.icono} />
                  {s.texto}
                </button>
              </li>
            ))}
          </ul>
        </nav>
        <div className="min-w-0">
          {seccion === 'resumen' && (
            <Resumen perfil={perfil} usuario={usuario} pedidos={pedidos} errorPedidos={errorPedidos} mfaActivo={mfaActivo} irA={irA} />
          )}
          {seccion === 'pedidos' && <Pedidos pedidos={pedidos} error={errorPedidos} />}
          {seccion === 'datos' && <MisDatos perfil={perfil} correo={correo} irA={irA} />}
          {seccion === 'seguridad' && <Seguridad usuario={usuario} factores={factores} recargar={recargarSeguridad} />}
        </div>
      </div>
    </div>
  )
}

// ——— Piezas ———————————————————————————————————————————————————————————————————

function Dato({ titulo, valor, detalle }: { titulo: string; valor: ReactNode; detalle?: ReactNode }) {
  return (
    <div className="tarjeta p-4">
      <p className="text-sm text-suave">{titulo}</p>
      <p className="mt-1 text-2xl font-bold tabular-nums">{valor}</p>
      {detalle && <p className="mt-0.5 text-xs text-suave">{detalle}</p>}
    </div>
  )
}

function Paso({ listo, titulo, detalle, accion }: { listo: boolean; titulo: string; detalle: ReactNode; accion?: ReactNode }) {
  return (
    <li className="flex flex-wrap items-center gap-3 py-3">
      <span className={`flex size-8 shrink-0 items-center justify-center rounded-full ${listo ? 'bg-ok-fondo text-ok' : 'bg-aviso-fondo text-aviso'}`}>
        <Icono nombre={listo ? 'check' : 'alerta'} />
        <span className="sr-only">{listo ? 'Listo:' : 'Pendiente:'}</span>
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold">{titulo}</p>
        <p className="text-sm text-suave">{detalle}</p>
      </div>
      {accion}
    </li>
  )
}

// ——— Resumen ——————————————————————————————————————————————————————————————————

function Resumen({ perfil, usuario, pedidos, errorPedidos, mfaActivo, irA }: {
  perfil: Perfil
  usuario: User | null
  pedidos: Pedido[] | null
  errorPedidos: boolean
  mfaActivo: boolean
  irA: (s: Seccion) => void
}) {
  const lista = pedidos ?? []
  const vigentes = lista.filter((p) => p.estado !== 'perdida')
  const total = vigentes.reduce((s, p) => s + (p.total_cop ?? 0), 0)
  return (
    <div className="space-y-5">
      {!perfil.bienvenida_usada && (
        <div className="flex flex-wrap items-center gap-3 rounded-lg bg-ok-fondo p-4 text-ok">
          <Icono nombre="etiqueta" className="size-5" />
          <p className="min-w-0 flex-1 text-sm">
            <strong>Tienes {PCT_BIENVENIDA} % de descuento en tu primera compra.</strong> Se aplica solo al hacer tu pedido.
          </p>
          <Link to="/" className="btn-primario btn-compacto">Ir al catálogo</Link>
        </div>
      )}
      <div className="grid gap-3 sm:grid-cols-3">
        <Dato titulo="Pedidos" valor={pedidos ? lista.length : '—'} detalle={pedidos ? `${vigentes.length} vigentes` : undefined} />
        <Dato titulo="Total en pedidos" valor={pedidos ? cop(total) : '—'} detalle="Sin contar los perdidos" />
        <Dato titulo="Último pedido" valor={lista[0] ? <span className="text-lg">{fecha(lista[0].recibida_at)}</span> : '—'} detalle={lista[0]?.codigo} />
      </div>
      <Bloque titulo="Estado de tu cuenta" detalle="Lo que tienes configurado y lo que te recomendamos.">
        <ul className="-my-3 divide-y divide-linea">
          <Paso
            listo={Boolean(usuario?.email_confirmed_at)}
            titulo="Correo confirmado"
            detalle={usuario?.email_confirmed_at ? `Confirmado el ${fecha(usuario.email_confirmed_at)}` : 'Confirma tu correo desde el enlace que te enviamos.'}
          />
          <Paso listo titulo="Datos de contacto" detalle={`${NOMBRE_TIPO[perfil.tipo]} · ${perfil.telefono}`} accion={<button type="button" className="btn-secundario btn-compacto" onClick={() => irA('datos')}>Revisar</button>} />
          <Paso
            listo={mfaActivo}
            titulo="Verificación en dos pasos"
            detalle={mfaActivo ? 'Activa: al ingresar te pedimos un código de tu app.' : 'Recomendada: protege tu cuenta aunque alguien conozca tu contraseña.'}
            accion={!mfaActivo && <button type="button" className="btn-primario btn-compacto" onClick={() => irA('seguridad')}>Activar</button>}
          />
          <Paso
            listo
            titulo="Promociones"
            detalle={perfil.autoriza_marketing ? 'Recibes promociones y novedades.' : 'No recibes promociones.'}
            accion={<button type="button" className="btn-secundario btn-compacto" onClick={() => irA('datos')}>Cambiar</button>}
          />
        </ul>
      </Bloque>
      <Bloque
        titulo="Pedidos recientes"
        acciones={lista.length > 0 && <button type="button" className="btn-secundario btn-compacto" onClick={() => irA('pedidos')}>Ver todos</button>}
      >
        {errorPedidos && <Mensaje tipo="error">No pudimos cargar tus pedidos. Recarga la página.</Mensaje>}
        {!errorPedidos && pedidos === null && <p className="text-sm text-suave">Cargando…</p>}
        {!errorPedidos && pedidos?.length === 0 && <SinPedidos />}
        {lista.length > 0 && (
          <ul className="-my-3 divide-y divide-linea">
            {lista.slice(0, 3).map((p) => (
              <li key={p.codigo} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-3 text-sm">
                <span className="font-mono font-semibold">{p.codigo}</span>
                <span className="text-suave">{fecha(p.recibida_at)}</span>
                <Sello tono={TONO_ESTADO[p.estado] ?? 'neutro'}>{ESTADOS[p.estado] ?? p.estado}</Sello>
                <span className="ml-auto font-semibold tabular-nums">{cop(p.total_cop)}</span>
              </li>
            ))}
          </ul>
        )}
      </Bloque>
    </div>
  )
}

function SinPedidos() {
  return (
    <div className="py-6 text-center text-sm text-suave">
      <p>Aún no tienes pedidos.</p>
      <Link className="btn-primario btn-compacto mt-3" to="/">Ir al catálogo</Link>
    </div>
  )
}

// ——— Pedidos ——————————————————————————————————————————————————————————————————

function Pedidos({ pedidos, error }: { pedidos: Pedido[] | null; error: boolean }) {
  return (
    <Bloque titulo="Mis pedidos" detalle="Cada pedido que hiciste con tu cuenta, del más reciente al más antiguo.">
      {error && <Mensaje tipo="error">No pudimos cargar tus pedidos. Recarga la página.</Mensaje>}
      {!error && pedidos === null && <p className="text-sm text-suave">Cargando…</p>}
      {!error && pedidos?.length === 0 && <SinPedidos />}
      <ul className="space-y-3">
        {(pedidos ?? []).map((p) => {
          const pago = PAGOS[p.estado_pago] ?? { texto: p.estado_pago, tono: 'neutro' as Tono }
          const unidades = p.items.reduce((s, i) => s + i.cantidad, 0)
          return (
            <li key={p.codigo} className="rounded-lg border border-linea">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-linea bg-papel/60 px-4 py-2.5">
                <p className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <span className="font-mono font-semibold">{p.codigo}</span>
                  <span className="text-sm text-suave">{fecha(p.recibida_at)}</span>
                </p>
                <Sello tono={TONO_ESTADO[p.estado] ?? 'neutro'}>{ESTADOS[p.estado] ?? p.estado}</Sello>
              </div>
              <div className="grid gap-4 p-4 sm:grid-cols-[minmax(0,1fr)_14rem]">
                <div className="min-w-0">
                  <p className="text-xs font-semibold tracking-wide text-suave uppercase">{unidades} {unidades === 1 ? 'unidad' : 'unidades'}</p>
                  <ul className="mt-1 space-y-0.5 text-sm">
                    {p.items.map((i) => (
                      <li key={i.producto} className="flex justify-between gap-3">
                        <span className="min-w-0 break-words">{i.producto}</span>
                        <span className="shrink-0 tabular-nums text-suave">× {i.cantidad}</span>
                      </li>
                    ))}
                  </ul>
                </div>
                <dl className="space-y-1 text-sm">
                  {p.subtotal_cop !== undefined && p.descuento_cop ? (
                    <>
                      <div className="flex justify-between"><dt className="text-suave">Subtotal</dt><dd className="tabular-nums">{cop(p.subtotal_cop)}</dd></div>
                      <div className="flex justify-between text-ok">
                        <dt>Descuento{p.descuento_auto_tipo ? ` ${p.descuento_auto_tipo === 'mayorista' ? 'mayorista' : 'de bienvenida'}` : ''}</dt>
                        <dd className="tabular-nums">− {cop(p.descuento_cop)}</dd>
                      </div>
                    </>
                  ) : null}
                  <div className="flex justify-between border-t border-linea pt-1 font-bold"><dt>Total</dt><dd className="tabular-nums">{cop(p.total_cop)}</dd></div>
                  <div className="pt-1">
                    <Sello tono={pago.tono}>{pago.texto}{p.pago_metodo ? ` · ${NOMBRE_METODO[p.pago_metodo] ?? p.pago_metodo}` : ''}</Sello>
                  </div>
                </dl>
              </div>
              <div className="flex justify-end border-t border-linea px-4 py-2.5">
                <Link to={`/seguimiento?codigo=${encodeURIComponent(p.codigo)}`} className="btn-secundario btn-compacto">
                  Consultar seguimiento
                  <Icono nombre="derecha" />
                </Link>
              </div>
            </li>
          )
        })}
      </ul>
    </Bloque>
  )
}

// ——— Mis datos ————————————————————————————————————————————————————————————————

const ORDEN_DATOS = ['dat-nombre', 'dat-tel', 'dat-tipo-taller']

function MisDatos({ perfil, correo, irA }: { perfil: Perfil; correo: string; irA: (s: Seccion) => void }) {
  const { refrescar } = useCuenta()
  const notificar = useNotificar()
  const [nombre, setNombre] = useState(perfil.nombre)
  const [telefono, setTelefono] = useState(perfil.telefono)
  const [tipo, setTipo] = useState<TipoCliente>(perfil.tipo)
  const [marketing, setMarketing] = useState(Boolean(perfil.autoriza_marketing))
  const [intentado, setIntentado] = useState(false)
  const [error, setError] = useState('')
  const [guardando, setGuardando] = useState(false)

  const errores: Record<string, string> = {
    'dat-nombre': errorNombre(nombre),
    'dat-tel': errorTelefono(telefono),
    'dat-tipo-taller': errorTipo(tipo),
  }
  const cambios =
    nombre.trim() !== perfil.nombre || normalizarTelefono(telefono.trim()) !== perfil.telefono ||
    tipo !== perfil.tipo || marketing !== Boolean(perfil.autoriza_marketing)

  const descartar = () => {
    setNombre(perfil.nombre)
    setTelefono(perfil.telefono)
    setTipo(perfil.tipo)
    setMarketing(Boolean(perfil.autoriza_marketing))
    setIntentado(false)
    setError('')
  }

  const guardar = async (e: FormEvent) => {
    e.preventDefault()
    setIntentado(true)
    setError('')
    if (Object.values(errores).some(Boolean)) return enfocarPrimerError(ORDEN_DATOS, errores)
    setGuardando(true)
    const r = await supabase.rpc('cliente_actualizar_perfil', {
      p: { nombre: nombre.trim(), telefono: normalizarTelefono(telefono.trim()), tipo, autoriza_marketing: marketing },
    })
    setGuardando(false)
    if (r.error) return setError(mensajeError(r.error))
    setIntentado(false)
    notificar({ tipo: 'ok', texto: 'Tus datos quedaron guardados.' })
    refrescar()
  }

  const ver = (k: string) => (intentado ? errores[k] : '')

  return (
    <div className="space-y-5">
      <Bloque titulo="Mis datos" detalle="Los usamos para preparar y coordinar tus pedidos.">
        <form className="space-y-4" onSubmit={guardar} noValidate>
          <div className="grid gap-4 sm:grid-cols-2">
            <Campo
              id="dat-nombre"
              etiqueta="Nombre completo o del taller"
              autoComplete="name"
              maxLength={LIMITES.nombreMax}
              value={nombre}
              error={ver('dat-nombre')}
              onChange={(e) => setNombre(e.target.value)}
            />
            <Campo
              id="dat-tel"
              etiqueta="Teléfono celular"
              type="tel"
              autoComplete="tel"
              inputMode="tel"
              maxLength={LIMITES.telefonoMaxEntrada}
              value={telefono}
              error={ver('dat-tel')}
              onChange={(e) => setTelefono(e.target.value)}
            />
          </div>
          <Campo
            id="dat-correo"
            etiqueta="Correo electrónico"
            value={correo}
            readOnly
            ayuda={
              <>
                Para cambiarlo te pedimos confirmarlo por correo.{' '}
                <button type="button" className="font-semibold text-senal underline" onClick={() => irA('seguridad')}>Cambiar correo</button>
              </>
            }
          />
          <SelectorTipo prefijo="dat" valor={tipo} alCambiar={setTipo} error={ver('dat-tipo-taller')} />
          <label className="flex gap-3 rounded-md bg-papel p-3 text-sm">
            <input type="checkbox" className="mt-0.5 size-5 shrink-0 accent-senal" checked={marketing} onChange={(e) => setMarketing(e.target.checked)} />
            <span>
              <span className="block font-semibold">Recibir promociones y novedades</span>
              <span className="block text-suave">Puedes quitarlo cuando quieras.</span>
            </span>
          </label>
          {error && <Mensaje tipo="error">{error}</Mensaje>}
          <div className="flex flex-wrap justify-end gap-2 border-t border-linea pt-4">
            <button type="button" className="btn-secundario" onClick={descartar} disabled={!cambios || guardando}>Descartar</button>
            <button className="btn-primario" disabled={!cambios || guardando}>{guardando ? 'Guardando…' : 'Guardar cambios'}</button>
          </div>
        </form>
      </Bloque>
      <Bloque titulo="Privacidad">
        <ul className="space-y-2 text-sm">
          <li>
            Autorizaste el tratamiento de tus datos el <strong>{fecha(perfil.autoriza_datos_at ?? null)}</strong>
            {perfil.version_aviso ? <> (aviso {perfil.version_aviso})</> : null}. Consulta el{' '}
            <Link to="/privacidad" className="underline">aviso de privacidad</Link>.
          </li>
          <li className="text-suave">
            Para conocer, corregir o suprimir tus datos, o eliminar tu cuenta, escríbenos desde tu correo a{' '}
            <a className="underline" href={`mailto:${CORREO_SOPORTE}`}>{CORREO_SOPORTE}</a>.
          </li>
        </ul>
      </Bloque>
    </div>
  )
}

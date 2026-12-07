import { useEffect, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import {
  LIMITES, PCT_BIENVENIDA, PCT_MAYORISTA, UMBRAL_MAYORISTA, VERSION_AVISO, validarSolicitud,
} from '../../supabase/functions/_shared/validacion'
import { InterruptorMayorista } from '../components/InterruptorMayorista'
import { PagoSimulado } from '../components/PagoSimulado'
import { enviarSolicitud, type RespuestaSolicitud } from '../lib/api'
import { leerCampana } from '../lib/campana'
import { useCarrito } from '../lib/carrito'
import { useCatalogo } from '../lib/catalogo'
import { useCuenta } from '../lib/cuenta'
import { cop } from '../lib/formato'
import { enlaceTienda, whatsappConfigurado } from '../lib/whatsapp'

function Confirmacion({ r }: { r: RespuestaSolicitud }) {
  const mensaje = `Hola, acabo de enviar mi solicitud a Carsystem Repuestos con el código ${r.codigo} por ${cop(r.total_cop)}. ¿Me confirman si está disponible?`
  return (
    <div className="contenedor max-w-xl">
      <div className="tarjeta p-6">
        <h1 className="text-2xl">Recibimos tu solicitud</h1>
        <p className="mt-3 text-sm text-suave">Tu código de seguimiento</p>
        <p className="mt-1 rounded-md bg-papel p-3 text-center font-mono text-xl font-bold tracking-widest break-all">{r.codigo}</p>
        <p className="mt-3 text-sm">Guárdalo: con este código y los últimos 4 dígitos de tu teléfono puedes consultar el estado.</p>
        <p className="mt-3">
          Valor de referencia: <strong>{cop(r.total_cop)}</strong>
        </p>
        {r.descuento_tipo === 'mayorista' && <p className="text-sm font-semibold text-ok">Incluye {r.descuento_pct} % de precio mayorista.</p>}
        {r.descuento_tipo === 'bienvenida' && <p className="text-sm font-semibold text-ok">Incluye tu {r.descuento_pct} % de bienvenida.</p>}
        <p className="text-sm text-suave">
          {r.metodo_pago === 'contra_entrega' ? 'Pagas al recibir tu pedido. ' : ''}Un asesor confirma el precio final, el IVA y el domicilio.
        </p>
        {r.metodo_pago === 'pago_simulado' && <PagoSimulado codigo={r.codigo} total={r.total_cop} />}
        <div className="mt-5 flex flex-col gap-2 sm:flex-row">
          {whatsappConfigurado ? (
            <a className="btn-primario" href={enlaceTienda(mensaje)} target="_blank" rel="noopener noreferrer">
              Continuar por WhatsApp
            </a>
          ) : (
            <p className="rounded-md bg-aviso-fondo p-3 text-sm text-aviso">El número de WhatsApp aún no está configurado.</p>
          )}
          <Link className="btn-secundario" to="/seguimiento">
            Ver seguimiento
          </Link>
        </div>
      </div>
    </div>
  )
}

export default function Solicitud() {
  const { carrito, fijar, vaciar, unidades, mayorista } = useCarrito()
  const { perfil, refrescar } = useCuenta()
  const { productos } = useCatalogo()
  const [nombre, setNombre] = useState('')
  const [telefono, setTelefono] = useState('')
  const [vehiculo, setVehiculo] = useState('')
  const [tipo, setTipo] = useState('')
  const [metodoPago, setMetodoPago] = useState('')
  const [autorizaDatos, setAutorizaDatos] = useState(false)
  const [autorizaMarketing, setAutorizaMarketing] = useState(false)
  const [trampa, setTrampa] = useState('')
  const [errores, setErrores] = useState<Record<string, string>>({})
  const [errorGeneral, setErrorGeneral] = useState('')
  const [enviando, setEnviando] = useState(false)
  const [resultado, setResultado] = useState<RespuestaSolicitud | null>(null)

  useEffect(() => {
    if (!perfil) return
    setNombre((v) => v || perfil.nombre)
    setTelefono((v) => v || perfil.telefono)
    setTipo((v) => v || perfil.tipo)
  }, [perfil])

  if (resultado) return <Confirmacion r={resultado} />

  const items = Object.entries(carrito).map(([sku, cantidad]) => ({ sku, cantidad }))
  const nombreDe = (sku: string) => productos.find((p) => p.sku === sku)?.nombre ?? sku
  const subtotal = items.reduce((s, i) => s + (productos.find((p) => p.sku === i.sku)?.precio_cop ?? 0) * i.cantidad, 0)
  const aplicaMayorista = Boolean(perfil) && mayorista && unidades > UMBRAL_MAYORISTA
  const aplicaBienvenida = Boolean(perfil) && !aplicaMayorista && perfil?.bienvenida_usada === false
  const pct = aplicaMayorista ? PCT_MAYORISTA : aplicaBienvenida ? PCT_BIENVENIDA : 0
  const faltan = UMBRAL_MAYORISTA + 1 - unidades

  const enviar = async (e: FormEvent) => {
    e.preventDefault()
    setErrorGeneral('')
    const cuerpo = {
      nombre, telefono, vehiculo, tipo_cliente: tipo,
      autoriza_datos: autorizaDatos,
      autoriza_marketing: autorizaMarketing,
      version_aviso: VERSION_AVISO,
      campana: leerCampana(),
      metodo_pago: metodoPago,
      modo_mayorista: mayorista,
      items,
    }
    const v = validarSolicitud(cuerpo)
    if (!v.ok) {
      setErrores(v.errores)
      return
    }
    setErrores({})
    setEnviando(true)
    const r = await enviarSolicitud({ ...v.datos, sitio_web: trampa })
    setEnviando(false)
    if (r.ok) {
      vaciar()
      refrescar()
      setResultado(r.datos)
    } else {
      setErrorGeneral(r.error)
    }
  }

  return (
    <div className="contenedor max-w-2xl">
      <h1 className="text-2xl">Solicitud de cotización</h1>
      <form className="mt-4 space-y-5" onSubmit={enviar} noValidate>
        <section className="tarjeta p-4">
          <h2 className="text-lg">Productos</h2>
          {items.length === 0 ? (
            <p className="mt-2 text-suave">
              Aún no agregas productos.{' '}
              <Link to="/" className="underline">
                Ir al catálogo
              </Link>
            </p>
          ) : (
            <ul className="mt-2 divide-y divide-linea">
              {items.map(({ sku, cantidad }) => (
                <li key={sku} className="flex flex-wrap items-center justify-between gap-3 py-2">
                  <span>
                    {nombreDe(sku)} <span className="text-sm text-suave">{sku}</span>
                  </span>
                  <span className="flex items-center gap-1">
                    <button type="button" className="btn-secundario" aria-label={`Quitar una unidad de ${sku}`} onClick={() => fijar(sku, cantidad - 1)}>
                      −
                    </button>
                    <input
                      className="campo w-16! text-center"
                      type="number" min="1" max={LIMITES.cantidadMax}
                      aria-label={`Cantidad de ${sku}`}
                      value={cantidad}
                      onChange={(e) => fijar(sku, Math.trunc(Number(e.target.value)) || 0)}
                    />
                    <button type="button" className="btn-secundario" aria-label={`Agregar una unidad de ${sku}`} onClick={() => fijar(sku, cantidad + 1)}>
                      +
                    </button>
                  </span>
                </li>
              ))}
            </ul>
          )}
          {errores.items && <p className="error-campo">{errores.items}</p>}

          <div className="mt-3 border-t border-linea pt-3">
            <InterruptorMayorista />
            {perfil && mayorista && !aplicaMayorista && items.length > 0 && (
              <p className="mt-2 rounded-md bg-aviso-fondo p-2 text-sm text-aviso">
                Agrega {faltan} {faltan === 1 ? 'unidad más' : 'unidades más'} para obtener el precio mayorista.
              </p>
            )}
          </div>

          {subtotal > 0 && (
            <dl className="mt-3 space-y-1 border-t border-linea pt-3 text-right">
              <div>Subtotal: {cop(subtotal)}</div>
              {pct > 0 && (
                <div className="font-semibold text-ok">
                  {aplicaMayorista ? `Mayorista −${pct} %` : `Bienvenida −${pct} %`}: −{cop(Math.round((subtotal * pct) / 100))}
                </div>
              )}
              <div className="text-lg font-bold">Estimado: {cop(subtotal - Math.round((subtotal * pct) / 100))}</div>
              <div className="text-xs text-suave">El servidor calcula el valor definitivo al enviar.</div>
            </dl>
          )}
          {!perfil && (
            <p className="mt-3 text-sm">
              <Link to="/cuenta?registro=1" className="font-semibold underline">Regístrate</Link> y recibe {PCT_BIENVENIDA} % en tu primera compra.
            </p>
          )}
        </section>

        <section className="tarjeta space-y-4 p-4">
          <h2 className="text-lg">Tus datos</h2>
          <div>
            <label className="etiqueta" htmlFor="nombre">Nombre</label>
            <input id="nombre" className="campo" autoComplete="name" maxLength={LIMITES.nombreMax} value={nombre} onChange={(e) => setNombre(e.target.value)} />
            {errores.nombre && <p className="error-campo">{errores.nombre}</p>}
          </div>
          <div>
            <label className="etiqueta" htmlFor="telefono">Teléfono</label>
            <input id="telefono" className="campo" type="tel" inputMode="tel" autoComplete="tel" maxLength={LIMITES.telefonoMaxEntrada} value={telefono} onChange={(e) => setTelefono(e.target.value)} />
            {errores.telefono && <p className="error-campo">{errores.telefono}</p>}
          </div>
          <div>
            <label className="etiqueta" htmlFor="tipo">Tipo de cliente</label>
            <select id="tipo" className="campo" value={tipo} onChange={(e) => setTipo(e.target.value)}>
              <option value="">Selecciona…</option>
              <option value="taller">Taller</option>
              <option value="particular">Particular</option>
            </select>
            {errores.tipo_cliente && <p className="error-campo">{errores.tipo_cliente}</p>}
          </div>
          <div>
            <label className="etiqueta" htmlFor="vehiculo">Vehículo (marca, línea y año)</label>
            <input id="vehiculo" className="campo" maxLength={LIMITES.vehiculoMax} value={vehiculo} onChange={(e) => setVehiculo(e.target.value)} placeholder="Ej.: Chevrolet Sail 1.4 2016" />
            {errores.vehiculo && <p className="error-campo">{errores.vehiculo}</p>}
          </div>
          <div className="trampa" aria-hidden="true">
            <label htmlFor="sitio_web">No llenes este campo</label>
            <input id="sitio_web" name="sitio_web" tabIndex={-1} autoComplete="off" value={trampa} onChange={(e) => setTrampa(e.target.value)} />
          </div>
        </section>

        <fieldset className="tarjeta space-y-3 p-4">
          <legend className="px-1 text-lg font-bold">Método de pago</legend>
          <label className="flex gap-3">
            <input type="radio" name="metodo_pago" className="mt-1 size-5 shrink-0 accent-senal" checked={metodoPago === 'contra_entrega'} onChange={() => setMetodoPago('contra_entrega')} />
            <span>
              <strong>Contra entrega</strong>
              <span className="block text-sm text-suave">Pagas cuando recibes tu pedido.</span>
            </span>
          </label>
          <label className="flex gap-3">
            <input type="radio" name="metodo_pago" className="mt-1 size-5 shrink-0 accent-senal" checked={metodoPago === 'pago_simulado'} onChange={() => setMetodoPago('pago_simulado')} />
            <span>
              <strong>Pago en línea: PSE o tarjeta (simulación)</strong>
              <span className="block text-sm text-suave">Al enviar sigues los pasos con la pasarela Carsystem Pay: eliges el medio y tu banco, autorizas y recibes el comprobante. Es una demostración: no se mueve dinero.</span>
            </span>
          </label>
          {errores.metodo_pago && <p className="error-campo">{errores.metodo_pago}</p>}
        </fieldset>

        <section className="tarjeta space-y-3 p-4">
          <label className="flex gap-3">
            <input type="checkbox" className="mt-1 size-5 shrink-0 accent-senal" checked={autorizaDatos} onChange={(e) => setAutorizaDatos(e.target.checked)} />
            <span>
              Autorizo el tratamiento de mis datos personales conforme a la Ley 1581 de 2012 y al{' '}
              <Link to="/privacidad" target="_blank" className="underline">
                aviso de privacidad
              </Link>{' '}
              ({VERSION_AVISO}). <strong>Obligatorio.</strong>
            </span>
          </label>
          {errores.autoriza_datos && <p className="error-campo">{errores.autoriza_datos}</p>}
          <label className="flex gap-3">
            <input type="checkbox" className="mt-1 size-5 shrink-0 accent-senal" checked={autorizaMarketing} onChange={(e) => setAutorizaMarketing(e.target.checked)} />
            <span>Quiero recibir promociones de Carsystem. Opcional.</span>
          </label>
        </section>

        {errorGeneral && <p role="alert" className="rounded-md bg-peligro-fondo p-3 text-peligro">{errorGeneral}</p>}
        <button type="submit" className="btn-primario w-full" disabled={enviando}>
          {enviando ? 'Enviando…' : 'Enviar solicitud'}
        </button>
      </form>
    </div>
  )
}

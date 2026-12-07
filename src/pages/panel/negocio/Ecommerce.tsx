import { useMemo, useState } from 'react'
import { cop } from '../../../lib/formato'
import {
  cincoPruebasPrecio, cotizarPedido, evaluarVigenciaOferta, inventarioInv01, margenMinimo, type EstadoInv01, type FilaInv01,
} from '../../../lib/negocio/precios'
import { hoyColombia } from '../../../lib/negocio/tipos'
import {
  Aviso, BarraVista, BotonFila, Buscador, celda, celdaNum, contiene, Fila, Icono, ListaDatos, Modal, num, Panel, pct,
  Segmentos, selectorCompacto, Sello, Tabla, useVista, Vacio,
} from './comun'
import { DiagramaPasos } from './graficos'
import type { PropsPestana } from './Negocio'

const TONO_INV: Record<EstadoInv01, 'peligro' | 'aviso' | 'ok'> = { CRITICO: 'peligro', REORDENAR: 'aviso', OPTIMO: 'ok' }
const TEXTO_INV: Record<EstadoInv01, string> = { CRITICO: 'Crítico', REORDENAR: 'Reordenar', OPTIMO: 'Óptimo' }
const VISTAS = ['cotizador', 'inventario', 'ofertas', 'flujos'] as const

type Linea = { sku: string; cantidad: number }

function Cotizador({ datos }: Pick<PropsPestana, 'datos'>) {
  const inicial = (): Linea[] => [{ sku: datos.productos[0]?.sku ?? '', cantidad: 1 }]
  const [tipo, setTipo] = useState<'taller' | 'particular'>('taller')
  const [registrado, setRegistrado] = useState(true)
  const [mayorista, setMayorista] = useState(true)
  const [primera, setPrimera] = useState(true)
  const [oferta, setOferta] = useState('')
  const [fecha, setFecha] = useState(hoyColombia())
  const [lineas, setLineas] = useState<Linea[]>(inicial)

  const r = useMemo(
    () => cotizarPedido(datos, {
      tipo_cliente: tipo, cliente_registrado: registrado, modo_mayorista: mayorista, primera_compra: primera,
      codigo_oferta: oferta, fecha_evaluacion: fecha, items: lineas,
    }),
    [datos, tipo, registrado, mayorista, primera, oferta, fecha, lineas],
  )
  const precio = (sku: string) => datos.productos.find((p) => p.sku === sku)?.precio_cop ?? 0
  const cambiar = (i: number, cambio: Partial<Linea>) => setLineas((ls) => ls.map((l, j) => (j === i ? { ...l, ...cambio } : l)))
  const reiniciar = () => {
    setTipo('taller'); setRegistrado(true); setMayorista(true); setPrimera(true); setOferta(''); setFecha(hoyColombia()); setLineas(inicial())
  }

  return (
    <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,1fr)_18rem]">
      <Panel titulo="Pedido de prueba" detalle="Simulador con precios y costos de la base. No crea pedidos."
        acciones={<button type="button" className="btn-secundario btn-compacto" onClick={reiniciar}>Reiniciar</button>}>
        <div className="grid gap-3 sm:grid-cols-3">
          <div>
            <label className="etiqueta" htmlFor="ec-tipo">Tipo de cliente</label>
            <select id="ec-tipo" className="campo" value={tipo} onChange={(e) => setTipo(e.target.value as 'taller' | 'particular')}>
              <option value="taller">Taller</option>
              <option value="particular">Particular</option>
            </select>
          </div>
          <div>
            <label className="etiqueta" htmlFor="ec-oferta">Código de oferta</label>
            <input id="ec-oferta" className="campo" maxLength={30} value={oferta} placeholder="INAUGURA12" onChange={(e) => setOferta(e.target.value)} />
          </div>
          <div>
            <label className="etiqueta" htmlFor="ec-fecha">Fecha de evaluación</label>
            <input id="ec-fecha" type="date" className="campo" value={fecha} onChange={(e) => setFecha(e.target.value)} />
          </div>
        </div>
        <fieldset className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-sm">
          <legend className="sr-only">Condiciones del cliente</legend>
          <label className="flex items-center gap-2"><input type="checkbox" checked={registrado} onChange={(e) => setRegistrado(e.target.checked)} /> Cliente registrado</label>
          {tipo === 'taller'
            ? <label className="flex items-center gap-2"><input type="checkbox" checked={mayorista} onChange={(e) => setMayorista(e.target.checked)} /> Modo mayorista (&gt;24 uds: 20 %)</label>
            : <label className="flex items-center gap-2"><input type="checkbox" checked={primera} onChange={(e) => setPrimera(e.target.checked)} /> Primera compra (bienvenida 5 %)</label>}
        </fieldset>

        <div className="relative mt-4 overflow-x-auto rounded-md border border-linea">
          <table className="w-full min-w-[34rem] text-sm">
            <thead>
              <tr className="border-b border-linea bg-papel/70 text-left text-xs text-suave uppercase">
                <th scope="col" className="px-3 py-2 font-semibold tracking-wide">Producto</th>
                <th scope="col" className="w-24 px-3 py-2 font-semibold tracking-wide">Cantidad</th>
                <th scope="col" className="px-3 py-2 text-right font-semibold tracking-wide">Precio</th>
                <th scope="col" className="w-12 px-3 py-2"><span className="sr-only">Quitar</span></th>
              </tr>
            </thead>
            <tbody>
              {lineas.map((l, i) => (
                <tr key={i} className="border-b border-linea last:border-0">
                  <td className="px-3 py-1.5">
                    <label className="sr-only" htmlFor={`ec-sku-${i}`}>Producto {i + 1}</label>
                    <select id={`ec-sku-${i}`} className={`${selectorCompacto} w-full`} value={l.sku} onChange={(e) => cambiar(i, { sku: e.target.value })}>
                      {datos.productos.map((p) => <option key={p.sku} value={p.sku}>{p.sku} · {p.nombre}</option>)}
                    </select>
                  </td>
                  <td className="px-3 py-1.5">
                    <label className="sr-only" htmlFor={`ec-cant-${i}`}>Cantidad del producto {i + 1}</label>
                    <input id={`ec-cant-${i}`} type="number" min={1} max={99} className={`${selectorCompacto} w-20`} value={l.cantidad} onChange={(e) => cambiar(i, { cantidad: Number(e.target.value) })} />
                  </td>
                  <td className="px-3 py-1.5 text-right tabular-nums">{cop(precio(l.sku) * (l.cantidad || 0))}</td>
                  <td className="px-3 py-1.5 text-right">
                    {lineas.length > 1 && (
                      <button type="button" className="btn-icono border-transparent" aria-label={`Quitar producto ${i + 1}`} onClick={() => setLineas((ls) => ls.filter((_, j) => j !== i))}>
                        <Icono nombre="quitar" />
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {lineas.length < 20 && (
          <button type="button" className="btn-secundario btn-compacto mt-3" onClick={() => setLineas((ls) => [...ls, { sku: datos.productos[0]?.sku ?? '', cantidad: 1 }])}>
            <Icono nombre="mas" /> Agregar producto
          </button>
        )}
      </Panel>

      <Panel titulo="Resumen" className="lg:sticky lg:top-4">
        {!r.ok ? <Aviso tipo="error">{r.error}</Aviso> : (
          <div className="space-y-3 text-sm">
            <ListaDatos columnas={1} filas={[
              ['Subtotal', cop(r.cotizacion.subtotal_cop)],
              ['Unidades', num(r.cotizacion.unidades)],
              [`Descuento ${pct(r.cotizacion.descuento_efectivo_pct, 2)}`, `−${cop(r.cotizacion.descuento_cop)}`],
            ]} />
            <div className="flex items-baseline justify-between">
              <span className="font-semibold">Total</span>
              <span className="text-2xl font-semibold tabular-nums">{cop(r.cotizacion.total_cop)}</span>
            </div>
            <div className="flex items-center justify-between gap-2 rounded-md bg-papel p-2">
              <span>Margen final <strong className="whitespace-nowrap tabular-nums">{pct(r.cotizacion.margen_final_pct, 2)}</strong></span>
              {r.cotizacion.margen_final_pct >= r.cotizacion.margen_minimo_pct
                ? <Sello tono="ok">Sobre el mínimo</Sello>
                : <Sello tono="peligro">Bajo el mínimo</Sello>}
            </div>
            <p className="text-xs text-suave">
              Regla {r.cotizacion.regla_segmento} · {r.cotizacion.descuento_tipo ?? 'sin descuento'} · mínimo {pct(r.cotizacion.margen_minimo_pct)}
              {r.cotizacion.margen_protegido && ` · protegido: piso ${cop(r.cotizacion.piso_margen_cop)}`}
            </p>
            {r.cotizacion.credito_elegible && <Sello tono="ok">Elegible a crédito 15/30 días</Sello>}
            {r.cotizacion.notas.length > 0 && <ul className="list-disc space-y-1 pl-5 text-xs">{r.cotizacion.notas.map((n) => <li key={n}>{n}</li>)}</ul>}
            {r.cotizacion.items.some((it) => it.cantidad > it.stock_fisico) && (
              <Aviso tipo="info">Hay productos con más unidades que el stock físico: confirma con bodega antes de prometer entrega.</Aviso>
            )}
          </div>
        )}
      </Panel>
    </div>
  )
}

function DetalleProducto({ f, alCerrar }: { f: FilaInv01 | null; alCerrar: () => void }) {
  if (!f) return null
  const demanda = f.unidades_vendidas_jul_sep / 92
  return (
    <Modal abierto alCerrar={alCerrar}
      titulo={<span className="flex flex-wrap items-center gap-2">{f.sku} <Sello tono={TONO_INV[f.estado_inv01]}>{TEXTO_INV[f.estado_inv01]}</Sello></span>}
      subtitulo={`${f.nombre} · ${f.categoria} · ubicación ${f.ubicacion}`}
    >
      <div className="space-y-4">
        {f.cantidad_sugerida_compra > 0 && (
          <Aviso tipo={f.estado_inv01 === 'CRITICO' ? 'error' : 'info'}>
            Comprar {f.cantidad_sugerida_compra} unidades: el stock físico ({f.stock_fisico}) está {f.estado_inv01 === 'CRITICO' ? `bajo el mínimo (${f.stock_minimo})` : `en o bajo el punto de reorden (${f.punto_reorden_inv01})`}.
          </Aviso>
        )}
        <div className="grid gap-6 sm:grid-cols-2">
          <div>
            <h3 className="mb-1 text-xs font-semibold text-suave uppercase">Existencias</h3>
            <ListaDatos columnas={1} filas={[
              ['Stock físico (bodega)', num(f.stock_fisico)],
              ['Según la hoja', f.stock_registrado === null ? 'No está en la hoja' : `${num(f.stock_registrado)}${f.diferencia_registro ? ` (${f.diferencia_registro > 0 ? '+' : ''}${f.diferencia_registro})` : ''}`],
              ['Stock mínimo', num(f.stock_minimo)],
              ['Punto de reorden', num(f.punto_reorden_inv01)],
              ['Cobertura', f.dias_cobertura === null ? 'Sin ventas' : `${f.dias_cobertura.toLocaleString('es-CO')} días`],
            ]} />
          </div>
          <div>
            <h3 className="mb-1 text-xs font-semibold text-suave uppercase">Demanda y precio</h3>
            <ListaDatos columnas={1} filas={[
              ['Vendidas jul–sep', num(f.unidades_vendidas_jul_sep)],
              ['Demanda diaria', demanda.toLocaleString('es-CO', { maximumFractionDigits: 2 })],
              ['Reposición', `${f.tiempo_reposicion_dias} días`],
              ['Precio', cop(f.precio_cop)],
              ['Costo promedio', cop(f.costo_promedio_cop)],
              ['Margen base', pct(f.margen_base_pct)],
            ]} />
          </div>
        </div>
      </div>
    </Modal>
  )
}

function Inventario({ datos }: Pick<PropsPestana, 'datos'>) {
  const inv = useMemo(() => inventarioInv01(datos), [datos])
  const [filtro, setFiltro] = useState<'todos' | EstadoInv01>('todos')
  const [busqueda, setBusqueda] = useState('')
  const [abierto, setAbierto] = useState<FilaInv01 | null>(null)
  const cuenta = (e: EstadoInv01) => inv.filter((f) => f.estado_inv01 === e).length
  const filas = inv.filter((f) => (filtro === 'todos' || f.estado_inv01 === filtro) && (!busqueda || contiene(`${f.sku} ${f.nombre} ${f.categoria}`, busqueda)))

  return (
    <Panel relleno={false} titulo="Inventario INV-01" detalle="Punto de reorden con la demanda de jul–sep (92 días) y el tiempo de reposición."
      acciones={
        <>
          <Segmentos etiqueta="Filtrar por estado" valor={filtro} alCambiar={setFiltro} opciones={[
            { id: 'todos', texto: `Todos ${inv.length}` },
            { id: 'CRITICO', texto: `Críticos ${cuenta('CRITICO')}` },
            { id: 'REORDENAR', texto: `Reordenar ${cuenta('REORDENAR')}` },
            { id: 'OPTIMO', texto: `Óptimos ${cuenta('OPTIMO')}` },
          ]} />
          <Buscador valor={busqueda} alCambiar={setBusqueda} etiqueta="Buscar producto" />
        </>
      }>
      {filas.length === 0 ? <Vacio>Ningún producto coincide con el filtro.</Vacio> : (
        <Tabla minimo="48rem" columnas={[
          { texto: 'Producto' }, { texto: 'Estado' }, { texto: 'Físico', derecha: true }, { texto: 'Hoja', derecha: true },
          { texto: 'Mínimo', derecha: true }, { texto: 'Reorden', derecha: true }, { texto: 'Cobertura', derecha: true }, { texto: 'Comprar', derecha: true },
        ]}>
          {filas.map((f) => (
            <Fila key={f.sku} alAbrir={() => setAbierto(f)}>
              <td className={celda}><BotonFila alAbrir={() => setAbierto(f)}>{f.sku}</BotonFila><div className="text-xs text-suave">{f.nombre}</div></td>
              <td className={celda}><Sello tono={TONO_INV[f.estado_inv01]}>{TEXTO_INV[f.estado_inv01]}</Sello></td>
              <td className={`${celdaNum} font-semibold`}>{f.stock_fisico}</td>
              <td className={celdaNum}>
                {num(f.stock_registrado)}
                {f.diferencia_registro !== null && f.diferencia_registro !== 0 && (
                  <span className={`ml-1 text-xs ${f.diferencia_registro < 0 ? 'text-peligro' : 'text-suave'}`}>({f.diferencia_registro > 0 ? '+' : ''}{f.diferencia_registro})</span>
                )}
              </td>
              <td className={celdaNum}>{f.stock_minimo}</td>
              <td className={celdaNum}>{f.punto_reorden_inv01}</td>
              <td className={celdaNum}>{f.dias_cobertura === null ? 'Sin ventas' : `${f.dias_cobertura.toLocaleString('es-CO')} d`}</td>
              <td className={`${celdaNum} font-semibold`}>{f.cantidad_sugerida_compra || '—'}</td>
            </Fila>
          ))}
        </Tabla>
      )}
      <DetalleProducto f={abierto} alCerrar={() => setAbierto(null)} />
    </Panel>
  )
}

function PruebasPrecio({ datos, alCerrar }: { datos: PropsPestana['datos']; alCerrar: () => void }) {
  const [pruebas] = useState(() => cincoPruebasPrecio(datos))
  return (
    <Modal abierto titulo="Pruebas de precio" subtitulo="Los 5 casos de precio del negocio sobre los datos actuales." alCerrar={alCerrar}
      pie={<button type="button" data-autofocus className="btn-secundario btn-compacto" onClick={alCerrar}>Cerrar</button>}>
      <div className="space-y-3">
        <Aviso tipo={pruebas.todas_en_verde ? 'ok' : 'error'}>{pruebas.aprobadas} de {pruebas.total} pruebas en verde.</Aviso>
        <ul className="divide-y divide-linea text-sm">
          {pruebas.resultados.map((x) => (
            <li key={x.id} className="flex items-start justify-between gap-3 py-2">
              <span>
                <strong className="font-mono">{x.id}</strong> {x.nombre}
                {x.total_cop !== null && <span className="block text-xs text-suave">Total {cop(x.total_cop)} · margen {pct(x.margen_final_pct, 2)}</span>}
              </span>
              <Sello tono={x.aprobado ? 'ok' : 'peligro'}>{x.aprobado ? 'Aprobada' : 'Falla'}</Sello>
            </li>
          ))}
        </ul>
      </div>
    </Modal>
  )
}

export default function Ecommerce({ datos }: PropsPestana) {
  const [vista, setVista] = useVista(VISTAS)
  const [pruebas, setPruebas] = useState(false)
  const hoy = hoyColombia()

  return (
    <>
      <BarraVista
        acciones={
          <button type="button" className="btn-secundario btn-compacto" onClick={() => setPruebas(true)}>
            <Icono nombre="ejecutar" /> Pruebas de precio
          </button>
        }
      >
        <Segmentos etiqueta="Vista de e-commerce" valor={vista} alCambiar={setVista} opciones={[
          { id: 'cotizador', texto: 'Cotizador' },
          { id: 'inventario', texto: 'Inventario' },
          { id: 'ofertas', texto: `Ofertas ${datos.ofertas.length}` },
          { id: 'flujos', texto: 'Recorrido y embudo' },
        ]} />
      </BarraVista>

      {vista === 'cotizador' && <Cotizador datos={datos} />}
      {vista === 'inventario' && <Inventario datos={datos} />}

      {vista === 'ofertas' && (
        <Panel relleno={false} titulo="Ofertas" detalle={`Vigencia evaluada con la fecha de hoy en Colombia. Margen mínimo ${pct(margenMinimo(datos))}.`}>
          {datos.ofertas.length === 0 ? <Vacio>No hay ofertas registradas.</Vacio> : (
            <Tabla minimo="44rem" columnas={[{ texto: 'Código' }, { texto: 'Oferta' }, { texto: 'Descuento', derecha: true }, { texto: 'Segmento' }, { texto: 'Vigencia' }, { texto: 'Hoy' }]}>
              {datos.ofertas.map((o) => {
                const v = evaluarVigenciaOferta(o, hoy)
                return (
                  <Fila key={o.oferta_id}>
                    <td className={`${celda} font-mono font-semibold`}>{o.codigo}</td>
                    <td className={celda}>{o.nombre}{o.descripcion && <div className="max-w-md text-xs text-suave">{o.descripcion}</div>}</td>
                    <td className={celdaNum}>{pct(o.porcentaje_descuento)}</td>
                    <td className={celda}>{o.segmento_objetivo}</td>
                    <td className={`${celda} whitespace-nowrap`}>{o.fecha_inicio} → {o.fecha_fin}</td>
                    <td className={celda}><Sello tono={v.vigente ? 'ok' : 'neutro'}>{v.vigente ? 'Vigente' : 'No vigente'}</Sello></td>
                  </Fila>
                )
              })}
            </Tabla>
          )}
        </Panel>
      )}

      {vista === 'flujos' && (
        <>
          <Panel titulo="Recorrido del cliente" detalle="Taller y particular siguen el mismo camino, con reglas distintas.">
            <DiagramaPasos tono="senal" pasos={[
              { titulo: 'Atribución', detalle: 'Llega con ?c= de la campaña' },
              { titulo: 'Segmento', detalle: 'Taller o particular' },
              { titulo: 'Reglas de precio', detalle: 'Margen mínimo y oferta' },
              { titulo: 'Seguimiento Make', detalle: 'Máx. 2 mensajes y RFM' },
            ]} />
          </Panel>
          <Panel titulo="Embudo de conversión" detalle="Del tráfico de redes al cierre.">
            <DiagramaPasos tono="ok" pasos={[
              { titulo: 'Tráfico', detalle: 'Redes y WhatsApp' },
              { titulo: 'Catálogo', detalle: 'Stock físico real' },
              { titulo: 'Cotización', detalle: 'Guardia de margen' },
              { titulo: 'Cierre', detalle: 'Entrega o crédito' },
            ]} />
          </Panel>
        </>
      )}

      {pruebas && <PruebasPrecio datos={datos} alCerrar={() => setPruebas(false)} />}
    </>
  )
}

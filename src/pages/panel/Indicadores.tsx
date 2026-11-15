import { useEffect, useState } from 'react'
import { CANALES, mensajeError } from '../../lib/formato'
import { supabase } from '../../lib/supabase'

type Datos = {
  linea_base: Record<string, number>
  piloto: Record<string, number | null> & { por_canal: Record<string, number>; por_campana: Record<string, number> }
  incluye_demo: boolean
}

const v = (n: number | null | undefined, sufijo = '') => (n === null || n === undefined ? 'Sin datos' : `${String(n).replace('.', ',')}${sufijo}`)

export default function Indicadores() {
  const [d, setD] = useState<Datos | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    supabase.rpc('gerencia_indicadores').then(({ data, error: e }) => {
      if (e) setError(mensajeError(e))
      else setD(data as unknown as Datos)
    })
  }, [])

  if (error) return <p role="alert" className="rounded-md bg-peligro-fondo p-3 text-peligro">{error}</p>
  if (!d) return <p>Cargando…</p>
  const { linea_base: b, piloto: p } = d

  const filas: [string, string, string][] = [
    ['Solicitudes o cotizaciones', v(b.cotizaciones), v(p.solicitudes)],
    ['Tasa de cierre', v(b.tasa_cierre, ' %'), v(p.tasa_cierre, ' %')],
    ['Precio enviado en 4 h o menos', `${v(b.precio_4h_pct, ' %')} (${b.precio_4h_n} de ${b.precio_con_dato})`, `${v(p.precio_4h_pct, ' %')} (${p.precio_4h_n} de ${p.con_precio})`],
    ['Mediana hasta enviar precio', v(b.mediana_horas, ' h'), v(p.mediana_horas, ' h')],
    ['Cierre con precio en 4 h o menos', v(b.cierre_con_4h, ' %'), v(p.cierre_con_4h, ' %')],
    ['Cierre con precio en más de 4 h', v(b.cierre_mas_4h, ' %'), v(p.cierre_mas_4h, ' %')],
  ]

  return (
    <div className="space-y-4">
      <h1 className="text-2xl">Indicadores</h1>
      {d.incluye_demo && <p className="rounded-md bg-aviso-fondo p-3 text-sm text-aviso">Incluye solicitudes de demostración ficticias: el piloto aún no representa datos reales.</p>}
      <section className="tarjeta overflow-x-auto p-4">
        <table className="w-full min-w-[32rem] text-sm">
          <thead>
            <tr className="border-b border-linea text-left text-suave">
              <th className="py-2 font-semibold">Indicador</th>
              <th className="font-semibold">Línea base (jul–sep 2026)</th>
              <th className="font-semibold">Piloto</th>
            </tr>
          </thead>
          <tbody>
            {filas.map(([nombre, base, piloto]) => (
              <tr key={nombre} className="border-b border-linea last:border-0">
                <td className="py-2 pr-3 font-semibold">{nombre}</td>
                <td className="pr-3">{base}</td>
                <td>{piloto}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
      <section className="grid gap-4 sm:grid-cols-2">
        <div className="tarjeta p-4">
          <h2 className="text-lg">Por canal</h2>
          <ul className="mt-2 text-sm">
            {Object.entries(p.por_canal).map(([c, n]) => (
              <li key={c} className="flex justify-between py-1"><span>{CANALES[c] ?? c}</span><strong>{n}</strong></li>
            ))}
          </ul>
        </div>
        <div className="tarjeta p-4">
          <h2 className="text-lg">Por campaña</h2>
          <ul className="mt-2 text-sm">
            {Object.entries(p.por_campana).map(([c, n]) => (
              <li key={c} className="flex justify-between py-1"><span>{c === 'sin_campana' ? 'Sin campaña' : c}</span><strong>{n}</strong></li>
            ))}
          </ul>
        </div>
      </section>
      <p className="text-sm text-suave">
        Línea base: {b.consultas_sin_vincular} consultas sin vincular a una cotización y {b.productos_exactos} de {b.productos_total} productos con inventario exacto ({b.unidades_hoja} unidades en hoja, {b.unidades_fisicas} físicas).
      </p>
    </div>
  )
}

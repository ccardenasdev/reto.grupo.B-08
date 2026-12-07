// Plantillas de los correos de Supabase Auth (supabase/templates), generadas por scripts/plantillas-correo.mjs.
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { PLANTILLAS, generarHtml, renderizar } from '../../scripts/plantillas-correo.mjs'

const sinCr = (s: string) => s.replace(/\r\n/g, '\n')
const config = sinCr(readFileSync('supabase/config.toml', 'utf8'))
const archivo = (nombre: string) => sinCr(readFileSync(`supabase/templates/${nombre}`, 'utf8'))

// Correos con enlace → tipo que verifica /cuenta/verificar.
const CON_ENLACE: Record<string, string> = { confirmacion: 'email', recuperacion: 'recovery', cambio_correo: 'email_change' }
const plantillas = Object.entries(PLANTILLAS)

describe('Plantillas de correo', () => {
  it.each(plantillas)('%s: el archivo está al día con el generador', (clave, p) => {
    expect(archivo(p.archivo)).toBe(generarHtml(clave))
  })

  it.each(plantillas)('%s: solo usa variables que Supabase entrega', (clave) => {
    // Una variable inexistente hace fallar el envío del correo en Supabase.
    const permitidas = CON_ENLACE[clave] ? ['Email', 'RedirectTo', 'TokenHash'] : ['Email']
    if (clave === 'cambio_correo') permitidas.push('NewEmail')
    const usadas = [...generarHtml(clave).matchAll(/\{\{(.*?)\}\}/g)].map((m) => m[1].trim())
    if (CON_ENLACE[clave]) expect(usadas).toContain('.TokenHash')
    for (const v of usadas) expect(permitidas.map((n) => `.${n}`)).toContain(v)
  })

  it.each(Object.entries(CON_ENLACE))('%s: el botón y el enlace alterno llevan a /cuenta/verificar (type=%s)', (clave, tipo) => {
    const enlace = `href="{{ .RedirectTo }}?token_hash={{ .TokenHash }}&type=${tipo}"`
    expect(generarHtml(clave).split(enlace)).toHaveLength(3)
  })

  it.each(plantillas)('%s: asunto y archivo coinciden con supabase/config.toml', (_clave, p) => {
    expect(config).toContain(`subject = "${p.asunto}"\ncontent_path = "./supabase/templates/${p.archivo}"`)
  })

  it.each(plantillas)('%s: sin scripts, comentarios ni imágenes, y liviano', (clave) => {
    const html = generarHtml(clave)
    expect(html).not.toMatch(/<script|<!--|<img|<iframe|<form/i)
    expect(html).not.toContain('http://')
    expect(html).toContain('soporte@carsystem.site')
    // Gmail recorta los correos de más de 102 KB.
    expect(Buffer.byteLength(html)).toBeLessThan(30_000)
  })

  it('el demo reemplaza las variables y escapa lo que escribe el usuario', () => {
    const html = renderizar('cambio_correo', {
      Email: 'taller@prueba.co', NewEmail: '<b>x</b>@prueba.co',
      RedirectTo: 'http://localhost:5173/cuenta/verificar', TokenHash: 'abc123',
    })
    expect(html).not.toContain('{{')
    expect(html).toContain('&lt;b&gt;x&lt;/b&gt;@prueba.co')
    expect(html).toContain('href="http://localhost:5173/cuenta/verificar?token_hash=abc123&type=email_change"')
  })
})

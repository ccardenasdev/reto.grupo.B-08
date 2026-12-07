// Plantillas de los correos de Supabase Auth (supabase/templates), con un solo diseño.
// Las genera este archivo: `node scripts/plantillas-correo.mjs` vuelve a escribir los .html.
// Las usa también el demo local (scripts/demo-auth.mjs) para mostrar los correos tal como llegarían.
//
// Variables de Supabase que se usan, solo estas: {{ .Email }}, {{ .NewEmail }} (cambio de correo),
// {{ .RedirectTo }} y {{ .TokenHash }}. Una variable que no existe hace fallar el envío del correo.
// Sin comentarios HTML ni imágenes externas: Supabase quita los comentarios y muchos lectores bloquean imágenes.
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const SITIO = 'https://carsystem.site'
const SOPORTE = 'soporte@carsystem.site'
const FUENTE = "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif"

// Los mismos colores de la app (src/index.css).
const C = {
  papel: '#f5f3ee', tinta: '#1b1e22', texto: '#33383e', grafito: '#2b3036', linea: '#d9d5cb', lineaSuave: '#ece9e2',
  fondoSuave: '#faf9f6', suave: '#5d636b', senal: '#c2410c', senalFondo: '#fdeee6',
  ok: '#1f6f43', okFondo: '#e0f0e6', aviso: '#8a5a00', avisoFondo: '#fbeecb', asesor: '#1e4f8a', asesorFondo: '#e0ebf7',
  peligro: '#b42318', peligroFondo: '#fde8e6',
}
const TONOS = {
  senal: [C.senal, C.senalFondo],
  asesor: [C.asesor, C.asesorFondo],
  ok: [C.ok, C.okFondo],
  aviso: [C.aviso, C.avisoFondo],
  peligro: [C.peligro, C.peligroFondo],
}

// ——— Piezas ———

const parrafo = (texto) => `<p style="margin:0 0 16px;">${texto}</p>`

const subtitulo = (texto) =>
  `<p style="margin:8px 0 12px;font-size:12px;font-weight:700;letter-spacing:0.06em;text-transform:uppercase;color:${C.suave};">${texto}</p>`

function boton(url, texto, { secundario = false } = {}) {
  const fondo = secundario ? '#ffffff' : C.senal
  const color = secundario ? C.grafito : '#ffffff'
  const borde = secundario ? `border:1px solid ${C.grafito};` : `border:1px solid ${C.senal};`
  return `<table role="presentation" border="0" cellpadding="0" cellspacing="0" class="boton" style="margin:4px 0 24px;">
<tr><td align="center" bgcolor="${fondo}" style="border-radius:8px;background-color:${fondo};${borde}">
<a href="${url}" target="_blank" style="display:inline-block;padding:14px 28px;font-family:${FUENTE};font-size:16px;font-weight:600;line-height:20px;color:${color};text-decoration:none;border-radius:8px;">${texto}</a>
</td></tr>
</table>`
}

function detalles(filas) {
  const celdas = filas
    .map(([etiqueta, valor], i) => {
      const linea = i < filas.length - 1 ? `border-bottom:1px solid ${C.lineaSuave};` : ''
      return `<tr>
<td valign="top" style="padding:10px 12px 10px 0;width:38%;font-size:13px;line-height:20px;color:${C.suave};${linea}">${etiqueta}</td>
<td valign="top" style="padding:10px 0;font-size:14px;line-height:20px;font-weight:600;color:${C.tinta};word-break:break-word;${linea}">${valor}</td>
</tr>`
    })
    .join('\n')
  return `<table role="presentation" width="100%" border="0" cellpadding="0" cellspacing="0" style="margin:0 0 24px;border:1px solid ${C.lineaSuave};border-radius:8px;background-color:${C.fondoSuave};">
<tr><td style="padding:4px 16px;">
<table role="presentation" width="100%" border="0" cellpadding="0" cellspacing="0">
${celdas}
</table>
</td></tr>
</table>`
}

function vinetas(items, { numeradas = false } = {}) {
  const filas = items
    .map((texto, i) => {
      const marca = numeradas
        ? `<span style="display:inline-block;width:22px;height:22px;border-radius:11px;background-color:${C.grafito};color:#ffffff;font-size:12px;font-weight:700;line-height:22px;text-align:center;">${i + 1}</span>`
        : `<span style="display:inline-block;width:22px;height:22px;border-radius:11px;background-color:${C.okFondo};color:${C.ok};font-size:12px;font-weight:700;line-height:22px;text-align:center;">&#10003;</span>`
      return `<tr>
<td valign="top" width="34" style="width:34px;padding:0 0 12px;">${marca}</td>
<td valign="top" style="padding:1px 0 12px;font-size:14px;line-height:21px;color:${C.texto};">${texto}</td>
</tr>`
    })
    .join('\n')
  return `<table role="presentation" width="100%" border="0" cellpadding="0" cellspacing="0" style="margin:0 0 12px;">
${filas}
</table>`
}

const enlaceAlterno = (url) =>
  `<p style="margin:0 0 6px;font-size:13px;line-height:20px;color:${C.suave};">¿El botón no funciona? Copia y pega este enlace en tu navegador:</p>
<p style="margin:0 0 24px;font-size:12px;line-height:18px;word-break:break-all;"><a href="${url}" target="_blank" style="color:${C.senal};text-decoration:underline;">${url}</a></p>`

function nota(titulo, texto, tono = 'aviso') {
  const [color, fondo] = TONOS[tono]
  return `<table role="presentation" width="100%" border="0" cellpadding="0" cellspacing="0" style="margin:0 0 20px;">
<tr><td style="padding:14px 16px;background-color:${fondo};border-left:4px solid ${color};border-radius:4px 8px 8px 4px;font-size:14px;line-height:21px;color:${C.tinta};">
<strong style="color:${color};">${titulo}</strong><br>${texto}
</td></tr>
</table>`
}

const correoSoporte = `<a href="mailto:${SOPORTE}" style="color:${C.senal};text-decoration:underline;">${SOPORTE}</a>`
const enlaceSitio = (ruta, texto) => `<a href="${SITIO}${ruta}" target="_blank" style="color:${C.senal};text-decoration:underline;">${texto}</a>`

const noFuisteTu = () => [
  subtitulo('¿No fuiste tú?'),
  vinetas(
    [
      `Crea una contraseña nueva con «¿Olvidaste tu contraseña?» en ${enlaceSitio('/cuenta?vista=recuperar', 'carsystem.site/cuenta')}.`,
      'En Mi cuenta → Seguridad, usa «Cerrar todas las sesiones».',
      `Escríbenos a ${correoSoporte} y cuéntanos qué pasó.`,
    ],
    { numeradas: true },
  ),
]

// Enlace de los correos con token: vuelve a la app que los pidió, que lo verifica en /cuenta/verificar.
const enlace = (tipo) => `{{ .RedirectTo }}?token_hash={{ .TokenHash }}&type=${tipo}`

// ——— Marco común ———

function marco({ titulo, etiqueta, tono, previa, cuerpo, motivo }) {
  const [color, fondo] = TONOS[tono]
  // Relleno invisible para que la vista previa del buzón muestre solo la frase de "previa".
  const relleno = '&nbsp;&zwnj;'.repeat(90)
  return `<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="x-apple-disable-message-reformatting">
<meta name="color-scheme" content="light">
<meta name="supported-color-schemes" content="light">
<title>${titulo}</title>
<style>
:root{color-scheme:light;supported-color-schemes:light}
body,table,td,a{-webkit-text-size-adjust:100%;-ms-text-size-adjust:100%}
table,td{mso-table-lspace:0pt;mso-table-rspace:0pt;border-collapse:separate}
a[x-apple-data-detectors]{color:inherit!important;text-decoration:none!important}
@media only screen and (max-width:620px){
.contenedor{width:100%!important}
.px{padding-left:24px!important;padding-right:24px!important}
.titulo{font-size:22px!important;line-height:28px!important}
.boton{width:100%!important}
.boton a{display:block!important;text-align:center!important}
.movil-oculto{display:none!important}
}
</style>
</head>
<body style="margin:0;padding:0;width:100%;background-color:${C.papel};">
<div style="display:none;font-size:1px;line-height:1px;max-height:0;max-width:0;opacity:0;overflow:hidden;mso-hide:all;">${previa}${relleno}</div>
<table role="presentation" width="100%" border="0" cellpadding="0" cellspacing="0" bgcolor="${C.papel}" style="background-color:${C.papel};">
<tr><td align="center" style="padding:32px 12px 40px;">
<table role="presentation" class="contenedor" width="600" border="0" cellpadding="0" cellspacing="0" style="width:600px;max-width:600px;font-family:${FUENTE};">

<tr><td style="padding:0 4px 18px;">
<table role="presentation" width="100%" border="0" cellpadding="0" cellspacing="0">
<tr>
<td valign="middle">
<table role="presentation" border="0" cellpadding="0" cellspacing="0"><tr>
<td width="34" height="34" align="center" valign="middle" bgcolor="${C.grafito}" style="width:34px;height:34px;border-radius:8px;background-color:${C.grafito};color:#ffffff;font-family:${FUENTE};font-size:17px;font-weight:800;line-height:34px;">C</td>
<td style="padding-left:10px;font-family:${FUENTE};font-size:18px;line-height:22px;color:${C.tinta};"><strong>Carsystem</strong> <span style="color:${C.suave};">Repuestos</span></td>
</tr></table>
</td>
<td class="movil-oculto" align="right" valign="middle" style="font-family:${FUENTE};font-size:12px;line-height:18px;color:${C.suave};">
<a href="${SITIO}" target="_blank" style="color:${C.suave};text-decoration:none;">carsystem.site</a>
</td>
</tr>
</table>
</td></tr>

<tr><td bgcolor="#ffffff" style="background-color:#ffffff;border:1px solid ${C.linea};border-radius:12px;">
<table role="presentation" width="100%" border="0" cellpadding="0" cellspacing="0">
<tr><td height="4" bgcolor="${C.senal}" style="height:4px;background-color:${C.senal};border-radius:12px 12px 0 0;font-size:0;line-height:0;">&nbsp;</td></tr>
<tr><td class="px" style="padding:36px 44px 4px;">
<span style="display:inline-block;padding:5px 12px;border-radius:999px;background-color:${fondo};color:${color};font-family:${FUENTE};font-size:12px;font-weight:700;line-height:16px;letter-spacing:0.04em;text-transform:uppercase;">${etiqueta}</span>
<h1 class="titulo" style="margin:18px 0 12px;font-family:${FUENTE};font-size:26px;line-height:32px;font-weight:800;color:${C.tinta};">${titulo}</h1>
</td></tr>
<tr><td class="px" style="padding:0 44px 24px;font-family:${FUENTE};font-size:15px;line-height:24px;color:${C.texto};">
${cuerpo}
</td></tr>
<tr><td class="px" style="padding:20px 44px 24px;border-top:1px solid ${C.lineaSuave};font-family:${FUENTE};font-size:13px;line-height:20px;color:${C.suave};">
<strong style="color:${C.tinta};">¿Necesitas ayuda?</strong> Responde este correo o escríbenos a ${correoSoporte}.
</td></tr>
</table>
</td></tr>

<tr><td align="center" style="padding:24px 16px 0;font-family:${FUENTE};font-size:12px;line-height:19px;color:${C.suave};">
<a href="${SITIO}/" target="_blank" style="color:${C.suave};text-decoration:underline;">Catálogo</a>&nbsp;&nbsp;·&nbsp;&nbsp;<a href="${SITIO}/seguimiento" target="_blank" style="color:${C.suave};text-decoration:underline;">Seguimiento de pedidos</a>&nbsp;&nbsp;·&nbsp;&nbsp;<a href="${SITIO}/cuenta" target="_blank" style="color:${C.suave};text-decoration:underline;">Mi cuenta</a>&nbsp;&nbsp;·&nbsp;&nbsp;<a href="${SITIO}/privacidad" target="_blank" style="color:${C.suave};text-decoration:underline;">Aviso de privacidad</a>
<p style="margin:14px 0 0;">${motivo}</p>
<p style="margin:8px 0 0;">Carsystem Repuestos · Repuestos para talleres y particulares<br>Prototipo académico del Bootcamp Estud-IA.</p>
</td></tr>

</table>
</td></tr>
</table>
</body>
</html>
`
}

const MOTIVO_ENLACE = 'Recibes este correo porque alguien usó esta dirección en carsystem.site. Si no fuiste tú, puedes ignorarlo.'
const MOTIVO_AVISO = 'Es un aviso de seguridad de tu cuenta: lo enviamos siempre, aunque no recibas promociones.'

// ——— Correos ———
// asunto: el mismo de supabase/config.toml (una prueba revisa que coincidan).

export const PLANTILLAS = {
  confirmacion: {
    archivo: 'confirmacion.html',
    asunto: 'Confirma tu correo para activar tu cuenta de Carsystem',
    etiqueta: 'Activa tu cuenta',
    tono: 'senal',
    titulo: 'Confirma tu correo',
    previa: 'Un clic y tu cuenta de Carsystem Repuestos queda activa.',
    motivo: MOTIVO_ENLACE,
    cuerpo: () => [
      parrafo('¡Hola! Gracias por registrarte en Carsystem Repuestos. Para activar tu cuenta, confirma que este correo es tuyo.'),
      boton(enlace('email'), 'Confirmar mi correo'),
      detalles([
        ['Cuenta', '{{ .Email }}'],
        ['El enlace vence', 'En 1 hora'],
        ['Uso', 'Una sola vez'],
      ]),
      subtitulo('Con tu cuenta'),
      vinetas([
        '<strong>5 % de descuento</strong> en tu primera compra.',
        '<strong>Precio mayorista:</strong> 20 % menos en pedidos de más de 24 unidades.',
        'Tus pedidos, su estado y tus datos en un solo lugar.',
      ]),
      enlaceAlterno(enlace('email')),
      nota('¿No creaste esta cuenta?', 'Ignora este correo. Sin confirmar, la cuenta no se activa.', 'asesor'),
    ],
  },

  recuperacion: {
    archivo: 'recuperacion.html',
    asunto: 'Crea una contraseña nueva para tu cuenta de Carsystem',
    etiqueta: 'Seguridad de la cuenta',
    tono: 'asesor',
    titulo: 'Crea una contraseña nueva',
    previa: 'Recibimos una solicitud para cambiar tu contraseña. El enlace vence en 1 hora.',
    motivo: MOTIVO_ENLACE,
    cuerpo: () => [
      parrafo('Recibimos una solicitud para cambiar la contraseña de tu cuenta de Carsystem Repuestos. Usa el botón para crear una nueva.'),
      boton(enlace('recovery'), 'Crear contraseña nueva'),
      detalles([
        ['Cuenta', '{{ .Email }}'],
        ['El enlace vence', 'En 1 hora'],
        ['Uso', 'Una sola vez'],
      ]),
      parrafo(
        `<span style="font-size:14px;color:${C.suave};">Si tienes activa la verificación en dos pasos, también te pediremos el código de tu app de autenticación.</span>`,
      ),
      enlaceAlterno(enlace('recovery')),
      nota('¿No pediste este cambio?', 'Ignora este correo. Tu contraseña actual sigue funcionando y nadie puede cambiarla sin este enlace.'),
    ],
  },

  cambio_correo: {
    archivo: 'cambio-correo.html',
    asunto: 'Confirma el cambio de correo de tu cuenta de Carsystem',
    etiqueta: 'Seguridad de la cuenta',
    tono: 'asesor',
    titulo: 'Confirma el cambio de correo',
    previa: 'Confirma el nuevo correo de tu cuenta de Carsystem Repuestos.',
    motivo: MOTIVO_ENLACE,
    cuerpo: () => [
      parrafo('Recibimos una solicitud para cambiar el correo con el que ingresas a Carsystem Repuestos.'),
      detalles([
        ['Correo actual', '{{ .Email }}'],
        ['Correo nuevo', '{{ .NewEmail }}'],
      ]),
      parrafo('Para terminar, abre el enlace de este correo y el del mensaje que enviamos a la otra dirección. El cambio se aplica cuando confirmes los dos.'),
      boton(enlace('email_change'), 'Confirmar el cambio'),
      enlaceAlterno(enlace('email_change')),
      nota('¿No pediste este cambio?', `No abras el enlace. Ingresa a tu cuenta, cambia tu contraseña y escríbenos a ${correoSoporte}.`, 'peligro'),
    ],
  },

  aviso_contrasena: {
    archivo: 'aviso-contrasena.html',
    asunto: 'Tu contraseña de Carsystem cambió',
    etiqueta: 'Aviso de seguridad',
    tono: 'asesor',
    titulo: 'Tu contraseña cambió',
    previa: 'Te avisamos porque la contraseña de tu cuenta acaba de cambiar.',
    motivo: MOTIVO_AVISO,
    cuerpo: () => [
      parrafo('La contraseña de tu cuenta de Carsystem Repuestos acaba de cambiar. Si fuiste tú, no tienes que hacer nada.'),
      detalles([
        ['Cuenta', '{{ .Email }}'],
        ['Cambio', 'Contraseña nueva'],
      ]),
      ...noFuisteTu(),
      boton(`${SITIO}/cuenta?seccion=seguridad`, 'Revisar la seguridad de mi cuenta', { secundario: true }),
    ],
  },

  aviso_correo: {
    archivo: 'aviso-correo.html',
    asunto: 'El correo de tu cuenta de Carsystem cambió',
    etiqueta: 'Aviso de seguridad',
    tono: 'asesor',
    titulo: 'El correo de tu cuenta cambió',
    previa: 'Se confirmó un correo nuevo para ingresar a tu cuenta.',
    motivo: MOTIVO_AVISO,
    cuerpo: () => [
      parrafo('Se confirmó el cambio de correo de tu cuenta de Carsystem Repuestos. Desde ahora ingresas y recibes los avisos en el correo nuevo.'),
      parrafo('Si fuiste tú, no tienes que hacer nada.'),
      nota('¿No fuiste tú?', `Escríbenos de inmediato a ${correoSoporte} desde este correo para recuperar tu cuenta.`, 'peligro'),
    ],
  },

  aviso_mfa_activada: {
    archivo: 'aviso-mfa-activada.html',
    asunto: 'Activaste la verificación en dos pasos en Carsystem',
    etiqueta: 'Cuenta más segura',
    tono: 'ok',
    titulo: 'Activaste la verificación en dos pasos',
    previa: 'Desde ahora, al ingresar te pediremos un código de tu app de autenticación.',
    motivo: MOTIVO_AVISO,
    cuerpo: () => [
      parrafo('Desde ahora, cada vez que ingreses a tu cuenta te pediremos, además de la contraseña, el código de 6 dígitos de tu app de autenticación.'),
      detalles([
        ['Cuenta', '{{ .Email }}'],
        ['Método', 'App de autenticación (TOTP)'],
      ]),
      nota('Cuida tu celular', `Si lo pierdes o cambias de equipo, escríbenos desde este correo a ${correoSoporte} para recuperar el acceso.`, 'ok'),
      ...noFuisteTu(),
    ],
  },

  aviso_mfa_desactivada: {
    archivo: 'aviso-mfa-desactivada.html',
    asunto: 'Desactivaste la verificación en dos pasos en Carsystem',
    etiqueta: 'Aviso de seguridad',
    tono: 'aviso',
    titulo: 'Desactivaste la verificación en dos pasos',
    previa: 'Tu cuenta ya no pide el código de tu app al ingresar.',
    motivo: MOTIVO_AVISO,
    cuerpo: () => [
      parrafo('La verificación en dos pasos de tu cuenta quedó desactivada: para ingresar ahora basta tu contraseña.'),
      detalles([
        ['Cuenta', '{{ .Email }}'],
        ['Cambio', 'Verificación en dos pasos desactivada'],
      ]),
      parrafo('Te recomendamos activarla de nuevo: protege tu cuenta aunque alguien conozca tu contraseña.'),
      boton(`${SITIO}/cuenta?seccion=seguridad`, 'Activarla de nuevo'),
      ...noFuisteTu(),
    ],
  },
}

/** HTML de la plantilla, con las variables de Supabase sin reemplazar. */
export function generarHtml(clave) {
  const p = PLANTILLAS[clave]
  return marco({ ...p, cuerpo: p.cuerpo().join('\n') })
}

const escapar = (v) =>
  String(v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])

/** Reemplaza las variables como lo haría Supabase. Para el demo local. */
export function renderizar(clave, variables) {
  return generarHtml(clave).replace(/\{\{ \.(\w+) \}\}/g, (_, nombre) => escapar(variables[nombre] ?? ''))
}

if (process.argv[1] && resolve(fileURLToPath(import.meta.url)) === resolve(process.argv[1])) {
  const destino = join(dirname(fileURLToPath(import.meta.url)), '..', 'supabase', 'templates')
  mkdirSync(destino, { recursive: true })
  for (const [clave, p] of Object.entries(PLANTILLAS)) {
    writeFileSync(join(destino, p.archivo), generarHtml(clave))
    console.log(`supabase/templates/${p.archivo}`)
  }
}

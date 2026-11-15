// Convierte dist/ en la salida que Vercel acepta con --prebuilt.
// En Windows la CLI de Vercel falla con EPERM al preparar su compilador; así no lo necesita.
// Las cabeceras y la redirección salen de vercel.json para que haya una sola fuente.
import fs from 'node:fs'
import path from 'node:path'

const salida = '.vercel/output'
const vercel = JSON.parse(fs.readFileSync('vercel.json', 'utf8'))
if (!fs.existsSync('dist/index.html')) {
  console.error('Primero ejecuta npm run build')
  process.exit(1)
}

fs.rmSync(salida, { recursive: true, force: true })
fs.mkdirSync(salida, { recursive: true })
fs.cpSync('dist', path.join(salida, 'static'), { recursive: true })

const cabeceras = Object.fromEntries(vercel.headers[0].headers.map((h) => [h.key, h.value]))
fs.writeFileSync(
  path.join(salida, 'config.json'),
  JSON.stringify(
    {
      version: 3,
      routes: [
        { src: '/(.*)', headers: cabeceras, continue: true },
        { handle: 'filesystem' },
        { src: '/(.*)', dest: '/index.html' },
      ],
    },
    null,
    2,
  ),
)
console.log('Salida lista en .vercel/output')

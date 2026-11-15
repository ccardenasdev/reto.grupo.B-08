// Agrega a dist/ las reglas que Netlify lee: cabeceras de seguridad y rutas de la app.
// Las cabeceras salen de vercel.json para que haya una sola fuente.
import fs from 'node:fs'

if (!fs.existsSync('dist/index.html')) {
  console.error('Primero ejecuta npm run build')
  process.exit(1)
}

const vercel = JSON.parse(fs.readFileSync('vercel.json', 'utf8'))
const cabeceras = vercel.headers[0].headers.map((h) => `  ${h.key}: ${h.value}`).join('\n')

fs.writeFileSync('dist/_headers', `/*\n${cabeceras}\n`)
fs.writeFileSync('dist/_redirects', '/* /index.html 200\n')
console.log('Carpeta dist lista para Netlify')

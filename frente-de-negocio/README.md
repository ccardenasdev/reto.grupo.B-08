# Carsystem Repuestos · Componente 8 (Frente de Negocio)

Sistema independiente construido a partir del análisis del repositorio base [`reto.grupo.B-08`](https://github.com/ccardenasdev/reto.grupo.B-08), implementando el **Componente 8: Frente de negocio** (Marketing Digital, Contenidos Digitales y E-Commerce) junto con las cuatro integraciones técnicas, la pasarela de alertas hacia Make (incluyendo modo jurado de 2 minutos) y el informe de negocio en `docs/negocio.md`.

## Requisitos

- **Node.js 22.13+ / 24+** (cero dependencias externas: utiliza `node:http`, `node:sqlite`, `node:test` y `node:assert`).

## Ejecución rápida

```bash
node src/server.mjs
```

Abre `http://localhost:5180` (o prueba atribución de campaña directa con `http://localhost:5180/?c=WA-CMP01` o `http://localhost:5180/?c=WA-LANZ01`).

## Pruebas automatizadas

```bash
node --test tests/*.test.mjs
```

## Estructura principal

- `src/db.mjs`: Base de datos SQLite precargada con el catálogo, inventario, 96 cotizaciones, 44 ventas, 5 campañas base (+ `WA-CMP01` y `WA-LANZ01`), 10 PQR reales, base de conocimiento (14 preguntas), versiones de instrucciones Gemini (8 casos) y cartera RFM.
- `src/engine/pricing.mjs`: Reglas de negocio E-Commerce (segmento `taller` vs `particular`, mayorista 20 %, bienvenida 5 %, oferta de inauguración con vigencia, protección de margen mínimo y punto de reorden `INV-01`).
- `src/engine/marketing.mjs`: Atribución `?c=`, CPA, costo máximo por venta, ROAS, embudo, simulación de -20 % inversión y disparo de alerta Make bajo umbral.
- `src/engine/rfm.mjs`: Cartera RFM (3 segmentos) restringida exclusivamente al rol `gerencia`.
- `src/engine/ai.mjs`: Base de conocimiento, instrucciones Gemini versionadas (8 casos), sanitización de expediente (sin PII), evaluación sobre las 10 PQR y resistencia a 3 ataques.
- `src/engine/make.mjs`: Integración webhook Make + monitor de seguimiento (2 horas en producción / **2 minutos en modo jurado**, máximo 2 mensajes).
- `docs/negocio.md`: Informe de negocio de dos páginas con criterios de aceptación, lectura del tablero, precisión/ataques IA, enlaces de diseño y recomendaciones firmadas por disciplina.
- `supabase/migrations/20261206000001_componente8.sql`: Migración SQL compatible con el esquema Postgres/Supabase del repositorio base.

# Pasarela de pagos Carsystem Pay

Antes era un servicio aparte (Node/Express, proyecto `carsystem-payment-gateway`). Ahora corre dentro de la base de
Supabase, en la migración [`20261207100001_pasarela.sql`](../../supabase/migrations/20261207100001_pasarela.sql), y se
usa desde tres lugares:

| Quién | Cómo | Para qué |
|---|---|---|
| Tienda | Edge Function `pagar` → `pasarela_pagar_pedido` | Cobrar un pedido con pago en línea |
| Panel (gerencia y dueño, con MFA) | Negocio → **Pagos** → `pasarela_panel_*` | Indicadores, historial, detalle, pendientes, CSV |
| Otros módulos (servidor) | `pasarela_crear_pago(clave, entrada)` con la service role | Equivale a `POST /api/payments` del servicio original |

No necesita secretos ni otro servidor. El esquema `pasarela` que dejó el servicio Node en producción no se toca.

## Equivalencias con el servicio original

| Servicio Node | Integrado |
|---|---|
| `POST /api/payments` + `Idempotency-Key` | `pasarela_crear_pago(p_clave, p_entrada)` (service role) |
| `GET /api/payments`, `/:id` | `pasarela_panel_listar(filtros, pagina, limite)`, `pasarela_panel_detalle(id)` |
| `POST /api/payments/:id/cancel` | `pasarela_panel_cancelar(id)` |
| `POST /api/payments/:id/simulate-settlement` | `pasarela_panel_confirmar(id, 'APROBADO' \| 'RECHAZADO')` |
| `GET /api/dashboard`, `/api/analytics/kpis` | `pasarela_panel_resumen(filtros)` (con `granularidad`: `dia`, `semana`, `mes`) |
| `GET /api/analytics/payments?format=csv` | `pasarela_panel_exportar(filtros)` + CSV en el navegador |
| Tablas `clientes`, `pagos`, `transacciones`, `idempotencia`, `idempotencia_intentos`, `historial`, `auditoria` | Las mismas con prefijo `pasarela_` (ya existía `public.clientes`) |
| Vistas `v_analytics_pagos`, `v_kpis_*` | `pasarela_analitica_pagos`, `pasarela_kpis_diarios`, `_semanales`, `_mensuales`, `_metodo_pago`, `_generales` |
| Webhook firmado del proveedor | No se portó: con el simulador, la confirmación de un pendiente se hace desde el panel |
| API keys, JWT, roles `admin`/`analyst`/`integrator` | Roles de la app: gerencia y dueño con MFA en el panel; service role en el servidor |

Las respuestas de `pasarela_crear_pago` conservan el formato de la API: `{ status, replayed, retry_after?, body }`, con
`body = { ok: true, data }` o `{ ok: false, error: { code, message, retryable, details } }`.

## Estados

```
EN_PROCESO ──▶ APROBADO | RECHAZADO | PENDIENTE | ERROR
ERROR      ──▶ EN_PROCESO                (reintento con la misma transacción)
PENDIENTE  ──▶ APROBADO | RECHAZADO | CANCELADO
APROBADO, RECHAZADO y CANCELADO son finales (los reembolsos no están en alcance).
```

Cada cambio queda en `pasarela_historial`, que solo admite inserciones (igual que `pasarela_auditoria`).

## Idempotencia

- La clave es obligatoria: 8 a 128 caracteres `[A-Za-z0-9_-.:]`. Vence a las 24 horas.
- El contenido se normaliza (espacios, correo en minúsculas, orden de las claves) y se guarda su SHA-256.
- Misma clave y mismo contenido: devuelve la respuesta original (`replayed: true`) sin volver a cobrar.
- Misma clave y otro contenido: `409 IDEMPOTENCY_KEY_CONFLICT`. Otra clave con la misma referencia: `409 REFERENCIA_DUPLICADA`.
- Falla temporal del banco: `503` o `504` con `retryable: true`; se reintenta con la misma clave sobre la misma transacción.
  Máximo 5 intentos (`502 REINTENTOS_AGOTADOS`). Una clave vencida sin terminar responde `410` y no cobra.
- Diferencia con el original: cada intento es una sola transacción de Postgres. Dos peticiones simultáneas con la misma
  clave se ordenan por el bloqueo de la fila; la segunda ve el resultado de la primera. La respuesta `202` (clave en
  proceso) se conserva por compatibilidad.

En la tienda, la clave se crea una vez por pedido (`solicitudes.pago_idempotency_key`), junto con el medio de pago y la
decisión del simulador del primer intento. Un reintento repite esa petición aunque el navegador pida otra cosa: igual
que con un banco real, cambiar de opinión no cambia un cobro ya enviado.

## Simulador

No se conecta a bancos ni mueve dinero. Es determinista: el identificador del proveedor es `SIM-` + 16 caracteres del
SHA-256 de la transacción, y la latencia (250 a 900 ms) se registra sin esperar.

| Escenario | Resultado |
|---|---|
| `APROBADO` (por defecto), `DUPLICADA` | Aprobado, `SIM_00` |
| `RECHAZADO` | Rechazado, `SIM_51` (fondos insuficientes) |
| `PENDIENTE` | Pendiente, `SIM_PEND`; se resuelve en el panel |
| `ERROR_TEMPORAL` | Falla el intento 1 (503); el 2 aprueba |
| `TIMEOUT` | Fallan los intentos 1 y 2 (504); el 3 aprueba |

La Edge Function `pagar` reintenta hasta 3 veces, así que en la tienda los dos últimos escenarios terminan aprobados y
el comprobante dice cuántas veces falló el banco.

## Seguridad

- El navegador no lee ninguna tabla ni vista de la pasarela (RLS sin políticas y permisos revocados).
- El valor y el cliente de un pedido salen de la base; el navegador solo envía el código, el medio y el escenario.
- No se guardan números de tarjeta, CVV, claves ni cuentas: la validación rechaza esos campos (`422`) y cualquier
  campo desconocido.
- `simular_pago` (el pago de demostración anterior) ya no se puede ejecutar.
- La exportación no incluye nombre, correo ni teléfono, se limita a 5000 filas y queda en `pasarela_auditoria`. El CSV
  neutraliza fórmulas (`=`, `+`, `-`, `@`) para que no se ejecuten al abrirlo en una hoja de cálculo.

## Power BI

Las vistas no exponen datos personales. Zona horaria: `America/Bogota`.

- **Solicitado**: toda orden registrada (`valor_solicitado`). **Procesado**: solo `APROBADO` (`valor_aprobado`).
- Tasa de aprobación = aprobados / solicitados × 100. Sobre resueltos = aprobados / (aprobados + rechazados) × 100.
- `pasarela_analitica_pagos` (1 fila por pago): `id_pago, id_transaccion, referencia_pago, metodo_pago, moneda,
  valor_solicitado, valor_aprobado, estado_pago, es_aprobado … es_error` (0/1), `fecha_creacion, fecha, anio, mes,
  semana_iso, dia_semana (1 = lunes), hora, fecha_procesamiento, duracion_ms, proveedor, codigo_respuesta, intentos`.

Para conectar Power BI a Postgres, cree un usuario de solo lectura (la contraseña, fuera del repositorio):

```sql
create role powerbi_lector login password '<definir>';
grant usage on schema public to powerbi_lector;
grant select on public.pasarela_analitica_pagos, public.pasarela_kpis_diarios, public.pasarela_kpis_semanales,
  public.pasarela_kpis_mensuales, public.pasarela_kpis_metodo_pago, public.pasarela_kpis_generales to powerbi_lector;
-- Las vistas usan los permisos de quien consulta: el lector necesita leer las tres tablas que cruzan.
grant select on public.pasarela_pagos, public.pasarela_transacciones, public.pasarela_idempotencia to powerbi_lector;
create policy bi_lectura on public.pasarela_pagos for select to powerbi_lector using (true);
create policy bi_lectura on public.pasarela_transacciones for select to powerbi_lector using (true);
create policy bi_lectura on public.pasarela_idempotencia for select to powerbi_lector using (true);
```

`pasarela_pagos` no tiene datos personales (el cliente está en `pasarela_clientes`, que el lector no ve).

También sirve el CSV del panel (Negocio → Pagos → Exportar CSV).

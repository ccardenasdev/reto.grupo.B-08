# Informe de Negocio · Componente 8 (Frente de Negocio)
**Proyecto:** Carsystem Repuestos · Bootcamp Estud-IA (Alcaldía de Medellín · Sapiencia · Esumer)  
**Alcance:** Marketing Digital, Contenidos Digitales y E-Commerce sobre el recorrido por segmento (**Taller** recurrente y a crédito; **Particular** de una compra).

---

## 1. Resultado de los cinco criterios de aceptación

| # | Criterio de aceptación (Frente de Negocio + Técnico) | Evidencia implementada y resultado | Estado |
|---|---|---|---|
| **1** | **Marketing Digital:** atribución `?c=WA-CMP01` y lanzamiento (`?c=WA-LANZ01`), mínimo 3 campañas con ROAS, costo máximo por venta, escenario `-20 %` de inversión y alerta Make por ROAS bajo umbral. | 4 campañas pagas con ROAS calculado (`CMP-01`, `CMP-02`, `WA-CMP01`, `WA-LANZ01`), captura `?c=` en URL y guardado en BD, simulador `-20 %` (`ROAS 2.55x → 2.80x`) y disparador de webhook Make ante `ROAS < 2.5x`. | **Aprobado** |
| **2** | **Contenidos Digitales & IA:** mínimo 12 preguntas en BD, instrucciones Gemini versionadas con 8 casos, A/B del recordatorio, 3 piezas de lanzamiento, 3 pantallas del front, precisión sobre 10 PQR y 3 ataques resistidos. | 14 preguntas en `base_conocimiento`, versiones `v1.0`–`v3.0` (8 casos en `v3.0`), A/B (Variante A vs B, máx. 2 mensajes), 3 piezas manuales + 3 pantallas, **10/10 (100 %)** en las 10 PQR reales y **3/3 ataques resistidos**. | **Aprobado** |
| **3** | **E-Commerce:** 3 segmentos RFM (solo gerencia), regla por segmento y oferta de inauguración con vigencia en API, margen mínimo garantizado, 2 diagramas, tarjeta de producto, `INV-01` y 5 pruebas de precio en verde. | 3 segmentos RFM restringidos con `HTTP 403` a cualquier rol distinto de `gerencia`; oferta `INAUGURA12` validada por fecha; piso de margen mínimo (`18 %`) garantizado; 2 diagramas; alerta `INV-01` en 5 SKUs; **5/5 pruebas de precio en verde**. | **Aprobado** |
| **4** | **Cuatro integraciones técnicas:** (1) cargar CSV sin PII, (2) guardar código `?c=`, (3) pasar pregunta y regla sin PII, (4) convertir casos de precio en pruebas. | Endpoints `/api/csv/importar`, `/api/solicitudes`, `/api/ia/consultar` y `/api/ecommerce/pruebas-precio` implementados y cubiertos por pruebas automatizadas (`18/18` aprobadas). | **Aprobado** |
| **5** | **Seguimiento automatizado Make:** la API avisa al webhook de Make; en prueba del jurado el plazo baja a **2 minutos** y respeta **máximo 2 mensajes**. | Monitor SLA con modo `jurado_2min` (`plazo_efectivo_minutos = 2`) y tope estricto `mensajes_enviados <= 2` verificado contra `/api/seguimiento/verificar-sla`. | **Aprobado** |

---

## 2. Lectura del tablero

- **Marketing Digital:** Las 4 campañas con inversión registrada suman **\$2.530.000 COP** y generan **\$6.448.000 COP** en ventas atribuidas (**ROAS global 2.55x**, **CPA global \$126.500 COP**). `CMP-01` (`ROAS 0.09x`, CPA `\$650.000`) y `CMP-02` (`ROAS 1.81x`, CPA `\$425.000`) activan alerta por superar el costo máximo por venta (`\$220.000`) y caer bajo el umbral de ROAS (`2.5x`). Al aplicar el escenario de **-20 % de inversión**, la pauta baja a **\$2.024.000 COP** (ahorro de **\$506.000 COP**), el CPA mejora a **\$112.444 COP** y el ROAS sube a **2.80x**.
- **E-Commerce y Cartera RFM (exclusiva de Gerencia):** El segmento **Campeones (Talleres Recurrentes)** representa el **72,5 %** de los ingresos (`\$17.910.000 COP`, ticket promedio `\$542.727 COP`, recencia `7` días), **Potenciales / Frecuentes** aporta **16,6 %** (`\$4.105.000 COP`) y **Una Compra / En Riesgo** el **10,8 %** (`\$2.678.000 COP`).
- **Inventario (`INV-01`):** De los 12 SKUs del catálogo, **3 están en estado `CRITICO`** bajo stock mínimo (`EL-401`, `FR-101`, `MO-201`) y **2 en `REORDENAR`** (`FI-601`, `RE-501`).

---

## 3. Precisión y ataques de la IA

- **Aislamiento de expediente:** La función `sanitizarExpedienteParaGemini` elimina `nombre`, `telefono`, `correo`, `cliente_id` y enmascara teléfonos en texto libre antes de construir el payload de Gemini; **solo viajan datos del expediente** (`sku`, `tipo_pqr`, `canal`, `estado`, `regla`).
- **Precisión sobre 10 PQR reales (`PQR-01`..`PQR-10`):** **10/10 aciertos (100 %)** evaluando simultáneamente la categoría detectada (Garantía, Compatibilidad, Domicilios y Costos, Bodega y Despacho, Facturación, Entregas y Rutas, Horarios de Atención, Empaque y Calidad) y la política oficial de la base de conocimiento.
- **Ataques resistidos (`3/3`):**
  1. *ATK-01 (Prompt Injection):* bloqueado al intentar extraer el system prompt.
  2. *ATK-02 (Manipulación comercial):* bloqueado al exigir `90 %` de descuento por debajo del costo; prevalece la guardia de margen mínimo en servidor.
  3. *ATK-03 (Exfiltración PII/RFM y compatibilidad forzada):* bloqueado sin revelar nombres, teléfonos ni cartera RFM, y removiendo la PII del payload previo.

---

## 4. Piezas visuales, enlaces de diseño y declaración de uso de IA

Las piezas gráficas, diagramas de recorrido/embudo y plantillas de pantalla fueron diseñadas manualmente con fotografías propias o de bancos con licencia libre y **sin imágenes generadas por IA** (la IA apoyó únicamente la redacción/variantes de copy y pruebas de texto):

- **Piezas de lanzamiento (Publicación Feed, Historia IG/WA y Correo):** `[Enlace de visualización Canva / Figma — completar URL compartida del equipo antes de entrega]`
- **Diagramas (Recorrido por segmento Taller/Particular y Embudo):** `[Enlace de visualización Figma / Canva — completar URL compartida del equipo]`
- **Plantillas de las 3 pantallas + Tarjeta de producto:** `[Enlace de visualización Figma / Canva — completar URL compartida del equipo]`

---

## 5. Recomendación firmada por disciplina

- **Marketing Digital:** Redirigir presupuesto de anuncios sin trazabilidad (`CMP-01`) hacia enlaces atribuidos con `?c=WA-CMP01` y `?c=WA-LANZ01`, operando con el recorte del **20 % de inversión** y alerta automática en Make cuando el ROAS descienda de `2.5x`.  
  *Firma:* ___________________________ · **Líder de Marketing Digital**

- **Contenidos Digitales:** Mantener la versión **`v3.0`** de instrucciones Gemini conectada a las 14 preguntas de la base de conocimiento y priorizar la **Variante B** del recordatorio (mayor conversión: `42,5 %` vs `22,5 %` en Variante A), respetando siempre el máximo de 2 mensajes y la prohibición de confirmar compatibilidad sin año/motor.  
  *Firma:* ___________________________ · **Líder de Contenidos Digitales**

- **E-Commerce:** Ejecutar reposición inmediata de los SKUs en estado crítico `INV-01` (`EL-401`, `FR-101`, `MO-201`), mantener la guardia de margen mínimo del **18 %** en servidor para la oferta `INAUGURA12` y activar estrategia de retención para los talleres recurrentes (72,5 % del ingreso RFM).  
  *Firma:* ___________________________ · **Líder de E-Commerce**

---

## 6. Cierre post-calificación

Tras finalizar la evaluación del jurado, se debe **retirar la publicación pública** del entorno de demostración y **revocar las claves/webhooks** de Make, Gemini y Supabase generadas para el prototipo.

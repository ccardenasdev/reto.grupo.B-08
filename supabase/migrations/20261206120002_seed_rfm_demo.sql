-- 15 · Datos ficticios de la cartera RFM para la demo.
-- Son los mismos 10 clientes de frente-de-negocio/src/db.mjs, para que ambos lados muestren las mismas cifras.
-- No son clientes reales. Para retirarlos: delete from public.rfm_cartera where cliente_codigo like 'CLI-%';

insert into public.rfm_cartera (
  cliente_codigo, tipo_cliente, modalidad_pago, cupo_credito_cop,
  recencia_dias, frecuencia_compras, monto_total_cop, margen_aportado_cop,
  r_score, f_score, m_score, segmento_rfm, ultima_compra
) values
  ('CLI-T01', 'taller', 'credito_30d', 8500000, 3, 14, 7840000, 2665600, 5, 5, 5, 'Campeones (Talleres Recurrentes)', '2026-12-03'),
  ('CLI-T02', 'taller', 'credito_30d', 6000000, 6, 11, 5920000, 1953600, 5, 5, 5, 'Campeones (Talleres Recurrentes)', '2026-11-30'),
  ('CLI-T03', 'taller', 'credito_15d', 4000000, 12, 8, 4150000, 1369500, 4, 4, 4, 'Campeones (Talleres Recurrentes)', '2026-11-24'),
  ('CLI-T04', 'taller', 'credito_15d', 3000000, 22, 5, 2480000, 818400, 3, 4, 4, 'Potenciales / Frecuentes', '2026-11-14'),
  ('CLI-P01', 'particular', 'contado', 0, 18, 3, 980000, 352800, 4, 3, 3, 'Potenciales / Frecuentes', '2026-11-18'),
  ('CLI-P02', 'particular', 'contado', 0, 25, 2, 645000, 225750, 3, 2, 2, 'Potenciales / Frecuentes', '2026-11-11'),
  ('CLI-T05', 'taller', 'credito_15d', 2000000, 68, 3, 1690000, 523900, 1, 3, 3, 'Una Compra / En Riesgo', '2026-09-29'),
  ('CLI-P03', 'particular', 'contado', 0, 49, 1, 385000, 108000, 2, 1, 2, 'Una Compra / En Riesgo', '2026-10-18'),
  ('CLI-P04', 'particular', 'contado', 0, 82, 1, 128000, 46000, 1, 1, 1, 'Una Compra / En Riesgo', '2026-09-15'),
  ('CLI-P05', 'particular', 'contado', 0, 10, 1, 475000, 161000, 4, 1, 2, 'Una Compra / En Riesgo', '2026-11-26')
on conflict (cliente_codigo) do nothing;

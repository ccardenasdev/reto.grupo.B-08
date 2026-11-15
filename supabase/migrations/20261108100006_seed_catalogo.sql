-- 06 · Catálogo del caso: productos.csv, inventario.csv y campanas.csv.
-- clientes.csv e interacciones.csv NO se importan.

insert into public.campanas (campana_id, nombre) values
  ('CMP-01', 'Vacaciones: revisa tus frenos'),
  ('CMP-02', 'Temporada de lluvias: baterías'),
  ('CMP-03', 'Descuentos por volumen para talleres'),
  ('CMP-04', 'Perfil de empresa en Google'),
  ('CMP-05', 'Contenido orgánico');

insert into public.productos
  (sku, nombre, categoria, precio_cop, marca, referencia, compatibilidad_texto, especificacion, garantia_meses, stock_minimo, ubicacion)
values
  ('FR-101', 'Pastillas de freno delanteras', 'Frenos', 128000, 'Frenotec', 'FT-D1729', 'Mazda 3 (2014–2019); Mazda 2 (2015–2020); CX-30 (2020–2022)', 'Juego x4 · compuesto semimetálico · con sensor acústico', 6, 15, 'Estantería A-1'),
  ('FR-102', 'Disco de freno ventilado', 'Frenos', 198000, 'Frenotec', 'FT-DV2580', 'Renault Logan y Sandero (2013–2020); Duster 4x2 (2012–2019)', 'Unidad · diámetro 259 mm · ventilado', 6, 6, 'Estantería A-2'),
  ('MO-201', 'Filtro de aceite', 'Motor', 42000, 'Filtrex', 'FX-O3416', 'Chevrolet Spark, Sail y Aveo; Renault 1.4/1.6 (rosca 3/4-16 UNF)', 'Unidad · rosca 3/4-16 · válvula antidrenaje', 3, 20, 'Estantería B-1'),
  ('MO-202', 'Kit de distribución', 'Motor', 420000, 'Motrix', 'MX-KT1400', 'Chevrolet Sail 1.4 (2011–2019); Aveo 1.4/1.6 (2008–2017)', 'Kit · correa + tensor + polea guía', 12, 4, 'Estantería B-2'),
  ('SU-301', 'Amortiguador delantero', 'Suspensión', 286000, 'Suspenflex', 'SF-A3320', 'Renault Sandero y Logan (2012–2019) · delantero, aplica ambos lados', 'Unidad · tipo McPherson · gas', 12, 8, 'Estantería C-1'),
  ('SU-302', 'Rótula de dirección', 'Suspensión', 98000, 'Suspenflex', 'SF-R0117', 'Chevrolet Spark GT y Beat (2011–2021)', 'Unidad · rótula inferior · con tuerca', 6, 8, 'Estantería C-2'),
  ('EL-401', 'Batería 12V 60Ah', 'Eléctrico', 385000, 'Voltara', 'VT-60-NS', 'Varios modelos · polaridad y borne según vehículo: confirmar con asesor', '12V · 60Ah · 500 CCA · libre de mantenimiento', 12, 8, 'Jaula D (bajo llave)-1'),
  ('EL-402', 'Alternador', 'Eléctrico', 690000, 'Voltara', 'VT-ALT90-S', 'Chevrolet Sail 1.4 (2013–2019) · conector de 3 pines', '90A · 12V · polea de 6 canales', 6, 2, 'Jaula D (bajo llave)-2'),
  ('RE-501', 'Radiador', 'Refrigeración', 475000, 'Termocar', 'TC-R1102', 'Chevrolet Spark GT y Beat (2011–2020) · transmisión mecánica', 'Unidad · aluminio/plástico · 2 filas', 6, 4, 'Estantería E-1'),
  ('RE-502', 'Termostato', 'Refrigeración', 76000, 'Termocar', 'TC-T0089', 'Renault motor K4M 1.6 16V', 'Unidad · apertura 89 °C · con empaque', 3, 10, 'Estantería E-2'),
  ('FI-601', 'Filtro de aire', 'Filtros', 59000, 'Filtrex', 'FX-A2215', 'Renault Logan, Sandero y Duster 1.6', 'Unidad · panel · papel de alta retención', 3, 15, 'Estantería F-1'),
  ('FI-602', 'Filtro de combustible', 'Filtros', 67000, 'Filtrex', 'FX-C0710', 'Chevrolet Sail y Aveo · filtro en línea', 'Unidad · metálico · conexión rápida', 3, 10, 'Estantería F-2');

insert into public.producto_privado (sku, proveedor, costo_promedio_cop, tiempo_reposicion_dias) values
  ('FR-101', 'Distribuidora Andina de Frenos', 82000, 3),
  ('FR-102', 'Distribuidora Andina de Frenos', 127000, 5),
  ('MO-201', 'Importadora Filtros del Valle', 28000, 7),
  ('MO-202', 'Motrix Colombia', 281000, 7),
  ('SU-301', 'Suspenflex Andina', 180000, 7),
  ('SU-302', 'Suspenflex Andina', 62000, 3),
  ('EL-401', 'Voltara Baterías', 277000, 10),
  ('EL-402', 'Voltara Baterías', 497000, 7),
  ('RE-501', 'Termocar S.A.S.', 314000, 10),
  ('RE-502', 'Termocar S.A.S.', 50000, 10),
  ('FI-601', 'Importadora Filtros del Valle', 34000, 10),
  ('FI-602', 'Importadora Filtros del Valle', 39000, 3);

insert into public.compatibilidades
  (sku, marca_vehiculo, modelo, anio_desde, anio_hasta, motor, condicion, requiere_asesor)
values
  ('FR-101', 'Mazda', '3', 2014, 2019, null, null, false),
  ('FR-101', 'Mazda', '2', 2015, 2020, null, null, false),
  ('FR-101', 'Mazda', 'CX-30', 2020, 2022, null, null, false),
  ('FR-102', 'Renault', 'Logan', 2013, 2020, null, null, false),
  ('FR-102', 'Renault', 'Sandero', 2013, 2020, null, null, false),
  ('FR-102', 'Renault', 'Duster', 2012, 2019, null, 'Solo versión 4x2', true),
  ('MO-201', 'Chevrolet', 'Spark', null, null, null, null, true),
  ('MO-201', 'Chevrolet', 'Sail', null, null, null, null, true),
  ('MO-201', 'Chevrolet', 'Aveo', null, null, null, null, true),
  ('MO-201', 'Renault', null, null, null, '1.4/1.6', 'Rosca 3/4-16 UNF', true),
  ('MO-202', 'Chevrolet', 'Sail', 2011, 2019, '1.4', null, false),
  ('MO-202', 'Chevrolet', 'Aveo', 2008, 2017, '1.4/1.6', null, false),
  ('SU-301', 'Renault', 'Sandero', 2012, 2019, null, 'Delantero, aplica ambos lados', false),
  ('SU-301', 'Renault', 'Logan', 2012, 2019, null, 'Delantero, aplica ambos lados', false),
  ('SU-302', 'Chevrolet', 'Spark GT', 2011, 2021, null, null, false),
  ('SU-302', 'Chevrolet', 'Beat', 2011, 2021, null, null, false),
  ('EL-401', null, null, null, null, null, 'Polaridad y borne según vehículo', true),
  ('EL-402', 'Chevrolet', 'Sail', 2013, 2019, '1.4', 'Conector de 3 pines', true),
  ('RE-501', 'Chevrolet', 'Spark GT', 2011, 2020, null, 'Transmisión mecánica', true),
  ('RE-501', 'Chevrolet', 'Beat', 2011, 2020, null, 'Transmisión mecánica', true),
  ('RE-502', 'Renault', null, null, null, 'K4M 1.6 16V', null, true),
  ('FI-601', 'Renault', 'Logan', null, null, null, null, true),
  ('FI-601', 'Renault', 'Sandero', null, null, null, null, true),
  ('FI-601', 'Renault', 'Duster', null, null, '1.6', null, true),
  ('FI-602', 'Chevrolet', 'Sail', null, null, null, 'Filtro en línea', true),
  ('FI-602', 'Chevrolet', 'Aveo', null, null, null, 'Filtro en línea', true);

-- El conteo físico entra como primer movimiento, con su fecha real.
-- El trigger de sellado solo se omite aquí, dentro de esta migración.
alter table public.movimientos_stock disable trigger movimientos_validar;
insert into public.movimientos_stock (sku, cantidad, tipo, motivo, creado_at)
select v.sku, v.fisico, 'conteo_inicial', 'Conteo físico del 30 de septiembre de 2026', timestamptz '2026-09-30 12:00:00-05'
from (values
  ('FR-101', 12), ('FR-102', 9), ('MO-201', 18), ('MO-202', 8), ('SU-301', 11), ('SU-302', 10),
  ('EL-401', 7), ('EL-402', 5), ('RE-501', 6), ('RE-502', 12), ('FI-601', 15), ('FI-602', 14)
) as v (sku, fisico);
alter table public.movimientos_stock enable trigger movimientos_validar;

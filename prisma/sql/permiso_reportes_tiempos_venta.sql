-- Permiso "reportes:tiempos-venta": ver el reporte "Tiempos de venta" en /reportes
-- (media, mediana y las ventas que más se tardaron, de abrir el proceso al pago
-- aprobado). El backend (GET /reportes/tiempos-venta en newApi) exige este permiso.
--
-- Como los demás reportes:<id>, NO se asigna a ningún rol aquí: se le da a cada
-- usuario o rol desde Admin → Usuarios / Roles (los reportes son de acceso explícito,
-- ni el Administrador los ve sin asignárselos; ver lib/reportes/catalogo.ts).
--
-- Idempotente: se puede correr más de una vez sin duplicar nada.
-- Correr en la base principal de la intranet (la que tiene `permisos_app`).

INSERT INTO permisos_app (id, recurso, accion)
SELECT 'clpermreptiemposventa', 'reportes', 'tiempos-venta'
WHERE NOT EXISTS (
  SELECT 1 FROM permisos_app WHERE recurso = 'reportes' AND accion = 'tiempos-venta'
);

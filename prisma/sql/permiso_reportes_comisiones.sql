-- Permiso "reportes:comisiones": ver el reporte "Dashboard de comisiones" en /reportes
-- (antes ventas/comisiones/dashboard en la intranet vieja): comisiones liquidadas en los
-- cierres del año y ventas por tipo, dato y lugar. El backend (GET /comisiones/dashboard
-- en newApi) acepta este permiso o comisiones:ver.
--
-- Como los demás reportes:<id>, NO se asigna a ningún rol aquí: se le da a cada
-- usuario o rol desde Admin → Usuarios / Roles (los reportes son de acceso explícito,
-- ni el Administrador los ve sin asignárselos; ver lib/reportes/catalogo.ts).
--
-- Idempotente: se puede correr más de una vez sin duplicar nada.
-- Correr en la base principal de la intranet (la que tiene `permisos_app`).

INSERT INTO permisos_app (id, recurso, accion)
SELECT 'clpermrepcomisiones', 'reportes', 'comisiones'
WHERE NOT EXISTS (
  SELECT 1 FROM permisos_app WHERE recurso = 'reportes' AND accion = 'comisiones'
);

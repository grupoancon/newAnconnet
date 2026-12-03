-- Asigna el permiso "reportes:tiempos-venta" a un usuario por su correo (override
-- "conceder" directo, igual que hacerlo desde Admin → Usuarios).
-- Antes: correr permiso_reportes_tiempos_venta.sql en la MISMA base.
-- Cambia el correo de abajo. Idempotente.

INSERT INTO usuarios_permisos_app (usuarioId, permisoId, modo)
SELECT u.id, p.id, 'conceder'
  FROM `user` u
  JOIN permisos_app p ON p.recurso = 'reportes' AND p.accion = 'tiempos-venta'
 WHERE u.email = 'CORREO_DEL_USUARIO@grupoancon.com'
   AND NOT EXISTS (
     SELECT 1 FROM usuarios_permisos_app x WHERE x.usuarioId = u.id AND x.permisoId = p.id
   );

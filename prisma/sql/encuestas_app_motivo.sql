-- Encuestas del App: motivo de las calificaciones bajas.
-- Cuando el usuario califica 1 o 2 en una pregunta de escala, la app le pide el
-- motivo y anconAPI lo guarda en survey_answers.comment. newApi lo muestra en el
-- reporte de la encuesta. Correr UNA vez en USERS_DB (donde está survey_answers).
--
-- Correr ANTES de desplegar anconAPI/newApi: las dos leen la columna y fallan si no existe.

ALTER TABLE survey_answers
  ADD COLUMN comment TEXT NULL AFTER option_id;

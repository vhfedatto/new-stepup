-- Garante NO BANCO que o treino e o exercício de cada item pertencem ao mesmo personal.
-- Até a V5 isso era só regra do service; um INSERT/UPDATE direto podia misturar donos.
-- Técnica: workout_exercises ganha personal_id, e as duas FKs passam a ser compostas:
--   (workout_id,  personal_id) -> workouts (id, personal_id)
--   (exercise_id, personal_id) -> exercises(id, personal_id)
-- Como as duas usam a MESMA coluna personal_id, treino e exercício precisam ter o mesmo dono.

-- 1) Dados existentes: se já houver item inconsistente, aborta listando-os. Não corrige sozinho,
--    porque a decisão (trocar o exercício? remover o item?) é do personal/equipe.
--    Verificação manual: ver docs/BANCO.md, seção "V6".
DO $$
DECLARE
    conflitos TEXT;
BEGIN
    SELECT string_agg(format('item %s: treino %s (personal %s) x exercício %s (personal %s)',
                             we.id, w.id, w.personal_id, e.id, e.personal_id), '; ' ORDER BY we.id)
    INTO conflitos
    FROM workout_exercises we
    JOIN workouts w ON w.id = we.workout_id
    JOIN exercises e ON e.id = we.exercise_id
    WHERE w.personal_id <> e.personal_id;

    IF conflitos IS NOT NULL THEN
        RAISE EXCEPTION 'V6 abortada: itens de treino com exercício de outro personal: %', conflitos
            USING HINT = 'Corrija workout_exercises.exercise_id para um exercício do mesmo personal e rode de novo.';
    END IF;
END $$;

-- 2) Alvos das FKs compostas.
ALTER TABLE exercises ADD CONSTRAINT uk_exercises_id_personal UNIQUE (id, personal_id);
ALTER TABLE workouts  ADD CONSTRAINT uk_workouts_id_personal  UNIQUE (id, personal_id);

-- 3) Nova coluna, preenchida a partir do treino (fonte de verdade do dono do item).
ALTER TABLE workout_exercises ADD COLUMN personal_id BIGINT;
UPDATE workout_exercises we
SET personal_id = w.personal_id
FROM workouts w
WHERE w.id = we.workout_id;
ALTER TABLE workout_exercises ALTER COLUMN personal_id SET NOT NULL;

-- 4) Troca as FKs simples pelas compostas (mesmos nomes; comportamento de exclusão mantido:
--    CASCADE a partir do treino, bloqueio a partir do exercício).
ALTER TABLE workout_exercises DROP CONSTRAINT fk_workout_exercises_workout;
ALTER TABLE workout_exercises DROP CONSTRAINT fk_workout_exercises_exercise;
ALTER TABLE workout_exercises ADD CONSTRAINT fk_workout_exercises_workout
    FOREIGN KEY (workout_id, personal_id) REFERENCES workouts (id, personal_id) ON DELETE CASCADE;
ALTER TABLE workout_exercises ADD CONSTRAINT fk_workout_exercises_exercise
    FOREIGN KEY (exercise_id, personal_id) REFERENCES exercises (id, personal_id);

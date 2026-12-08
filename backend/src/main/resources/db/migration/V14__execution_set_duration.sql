-- v1.2.x — Workout Player: duração cronometrada de cada série (opcional).
--
-- O cronômetro de execução do player mede o tempo entre "Iniciar série" e "Concluir série". Quando o aluno usa o
-- cronômetro, o valor medido (em segundos) é enviado junto com a série. NULL = a série não foi cronometrada:
-- séries antigas, séries registradas sem o cronômetro e registros pelo contrato anterior continuam NULL
-- (nenhum valor é inventado retroativamente). Limite de 6 h por série para barrar cronômetros esquecidos.
ALTER TABLE execution_sets ADD COLUMN duration_seconds INTEGER;

ALTER TABLE execution_sets ADD CONSTRAINT ck_execution_sets_duration
    CHECK (duration_seconds IS NULL OR duration_seconds BETWEEN 1 AND 21600);

COMMENT ON COLUMN execution_sets.duration_seconds IS
    'Tempo cronometrado da série (s), medido pelo player; NULL = não cronometrada';

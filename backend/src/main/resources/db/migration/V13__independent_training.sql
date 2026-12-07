-- v1.2.0 / v0.1.2 — Treino independente: o aluno é o TITULAR da trajetória; o personal é um colaborador autorizado.
-- Só acrescenta colunas, tabelas e garantias. Nenhuma linha existente é apagada, e nada é preenchido com valor fictício:
--  - treinos antigos viram PRESCRIBED, com titular = usuário do vínculo e autor = personal (exatamente o que já eram);
--  - execuções antigas ganham titular e o nome do treino (o atual, marcado como snapshot_backfilled = TRUE);
--  - séries antigas são derivadas de performed_reps, SEM carga (load_type NULL = "não informada");
--  - novas permissões começam desligadas, inclusive nos vínculos existentes.
-- As funções de trigger usam "SET search_path FROM CURRENT": resolvem as tabelas no schema em que foram criadas.

-- ================================================================ exercícios: catálogo global, do aluno e do personal
-- Exatamente UM dono: personal_id (biblioteca privada do personal, como antes), owner_user_id (exercício próprio do
-- aluno) ou catalog_slug (catálogo global, compartilhado por todos, sem cópia por usuário).
ALTER TABLE exercises ALTER COLUMN personal_id DROP NOT NULL;
ALTER TABLE exercises ADD COLUMN owner_user_id BIGINT;
ALTER TABLE exercises ADD COLUMN catalog_slug VARCHAR(80);
ALTER TABLE exercises ADD COLUMN equipment VARCHAR(60);
ALTER TABLE exercises ADD COLUMN updated_at TIMESTAMP WITH TIME ZONE;
ALTER TABLE exercises ADD CONSTRAINT fk_exercises_owner FOREIGN KEY (owner_user_id) REFERENCES users (id);
ALTER TABLE exercises ADD CONSTRAINT uk_exercises_catalog_slug UNIQUE (catalog_slug);
ALTER TABLE exercises ADD CONSTRAINT ck_exercises_single_owner CHECK (num_nonnulls(personal_id, owner_user_id, catalog_slug) = 1);
ALTER TABLE exercises ADD CONSTRAINT ck_exercises_catalog_slug CHECK (catalog_slug IS NULL OR catalog_slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$');
CREATE INDEX ix_exercises_owner_active ON exercises (owner_user_id, active) WHERE owner_user_id IS NOT NULL;

-- Identidade estável: o dono de um exercício nunca muda (histórico e treinos continuam apontando para o mesmo registro).
CREATE FUNCTION exercises_owner_immutable() RETURNS trigger
    LANGUAGE plpgsql SET search_path FROM CURRENT AS $$
BEGIN
    IF NEW.personal_id IS DISTINCT FROM OLD.personal_id OR NEW.owner_user_id IS DISTINCT FROM OLD.owner_user_id
       OR NEW.catalog_slug IS DISTINCT FROM OLD.catalog_slug THEN
        RAISE EXCEPTION 'exercises: o dono do exercício % não muda', OLD.id USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
END $$;
CREATE TRIGGER tr_exercises_owner_immutable BEFORE UPDATE ON exercises FOR EACH ROW EXECUTE FUNCTION exercises_owner_immutable();

-- ================================================================ vínculo de treino: novas permissões e encerramento
ALTER TABLE students ADD COLUMN can_view_independent_workouts BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE students ADD COLUMN can_view_training_history BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE students ADD COLUMN can_view_training_metrics BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE students ADD COLUMN can_view_anamnesis_history BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE students ADD COLUMN ended_at TIMESTAMP WITH TIME ZONE;
ALTER TABLE students ADD COLUMN ended_by BIGINT;
ALTER TABLE students ADD CONSTRAINT fk_students_ended_by FOREIGN KEY (ended_by) REFERENCES users (id);
ALTER TABLE students ADD CONSTRAINT ck_students_ended CHECK ((ended_at IS NULL OR NOT active) AND (ended_at IS NULL) = (ended_by IS NULL));
-- Alvo da FK composta que amarra o titular do treino prescrito ao usuário do vínculo.
ALTER TABLE students ADD CONSTRAINT uk_students_id_personal_user UNIQUE (id, personal_id, user_id);

-- ================================================================ treinos: titular, autor e origem
ALTER TABLE workouts ADD COLUMN owner_user_id BIGINT;
ALTER TABLE workouts ADD COLUMN author_user_id BIGINT;
ALTER TABLE workouts ADD COLUMN origin VARCHAR(12);
ALTER TABLE workouts ADD COLUMN description VARCHAR(1000);
ALTER TABLE workouts ADD COLUMN copied_from_workout_id BIGINT;
ALTER TABLE workouts ADD COLUMN updated_at TIMESTAMP WITH TIME ZONE;

-- Todos os treinos existentes foram prescritos por um personal a um aluno vinculado.
UPDATE workouts w
SET owner_user_id = s.user_id, author_user_id = w.personal_id, origin = 'PRESCRIBED'
FROM students s
WHERE s.id = w.student_id;

ALTER TABLE workouts ALTER COLUMN owner_user_id SET NOT NULL;
ALTER TABLE workouts ALTER COLUMN author_user_id SET NOT NULL;
ALTER TABLE workouts ALTER COLUMN origin SET NOT NULL;
-- Treino independente não tem personal nem vínculo.
ALTER TABLE workouts ALTER COLUMN personal_id DROP NOT NULL;
ALTER TABLE workouts ALTER COLUMN student_id DROP NOT NULL;

ALTER TABLE workouts ADD CONSTRAINT fk_workouts_owner FOREIGN KEY (owner_user_id) REFERENCES users (id);
ALTER TABLE workouts ADD CONSTRAINT fk_workouts_author FOREIGN KEY (author_user_id) REFERENCES users (id);
ALTER TABLE workouts ADD CONSTRAINT fk_workouts_copied_from FOREIGN KEY (copied_from_workout_id) REFERENCES workouts (id) ON DELETE SET NULL;
-- Prescrito: personal, vínculo e autor = personal; independente: sem personal/vínculo e autor = titular.
ALTER TABLE workouts ADD CONSTRAINT ck_workouts_origin CHECK (
    (origin = 'PRESCRIBED' AND personal_id IS NOT NULL AND student_id IS NOT NULL AND author_user_id = personal_id)
 OR (origin = 'INDEPENDENT' AND personal_id IS NULL AND student_id IS NULL AND author_user_id = owner_user_id));
-- Prescrito: o titular é exatamente o usuário do vínculo (a FK antiga (student_id, personal_id) continua valendo).
ALTER TABLE workouts ADD CONSTRAINT fk_workouts_link_owner
    FOREIGN KEY (student_id, personal_id, owner_user_id) REFERENCES students (id, personal_id, user_id);
-- Alvo da FK composta das execuções (titular da execução = titular do treino).
ALTER TABLE workouts ADD CONSTRAINT uk_workouts_id_owner UNIQUE (id, owner_user_id);
CREATE INDEX ix_workouts_owner_active ON workouts (owner_user_id, active, created_at DESC);

-- Autoria nunca é alterada retroativamente, nem por SQL direto.
CREATE FUNCTION workouts_authorship_immutable() RETURNS trigger
    LANGUAGE plpgsql SET search_path FROM CURRENT AS $$
BEGIN
    IF NEW.owner_user_id IS DISTINCT FROM OLD.owner_user_id OR NEW.author_user_id IS DISTINCT FROM OLD.author_user_id
       OR NEW.origin IS DISTINCT FROM OLD.origin OR NEW.personal_id IS DISTINCT FROM OLD.personal_id
       OR NEW.student_id IS DISTINCT FROM OLD.student_id THEN
        RAISE EXCEPTION 'workouts: titular, autor e origem do treino % não mudam', OLD.id USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
END $$;
CREATE TRIGGER tr_workouts_authorship_immutable BEFORE UPDATE ON workouts FOR EACH ROW EXECUTE FUNCTION workouts_authorship_immutable();

-- Compatibilidade com escritores antigos (INSERT só com personal_id/student_id, como até a V12): sem origem
-- informada, o treino é PRESCRITO e titular/autor vêm do vínculo — a mesma regra do backfill acima. Nada é
-- inventado: sem vínculo válido os campos ficam nulos e as constraints recusam a linha.
CREATE FUNCTION workouts_legacy_insert() RETURNS trigger
    LANGUAGE plpgsql SET search_path FROM CURRENT AS $$
BEGIN
    IF NEW.origin IS NULL AND NEW.personal_id IS NOT NULL AND NEW.student_id IS NOT NULL THEN
        NEW.origin := 'PRESCRIBED';
        NEW.author_user_id := COALESCE(NEW.author_user_id, NEW.personal_id);
        IF NEW.owner_user_id IS NULL THEN
            SELECT s.user_id INTO NEW.owner_user_id FROM students s WHERE s.id = NEW.student_id AND s.personal_id = NEW.personal_id;
        END IF;
    END IF;
    RETURN NEW;
END $$;
CREATE TRIGGER tr_workouts_legacy_insert BEFORE INSERT ON workouts FOR EACH ROW EXECUTE FUNCTION workouts_legacy_insert();

-- ================================================================ itens do treino
-- As FKs compostas da V6 (mesmo personal no treino e no exercício) continuam valendo para os prescritos.
-- Como elas não são verificadas quando personal_id é NULL (MATCH SIMPLE), o item ganha FKs simples para existência
-- e um trigger que garante: personal_id do item = do treino; em treino independente, exercício do catálogo ou do titular.
ALTER TABLE workout_exercises ALTER COLUMN personal_id DROP NOT NULL;
ALTER TABLE workout_exercises ADD COLUMN load_value NUMERIC(6, 2);
ALTER TABLE workout_exercises ADD COLUMN load_unit VARCHAR(2);
ALTER TABLE workout_exercises ADD COLUMN notes VARCHAR(300);
ALTER TABLE workout_exercises ADD CONSTRAINT fk_workout_exercises_workout_ref FOREIGN KEY (workout_id) REFERENCES workouts (id) ON DELETE CASCADE;
ALTER TABLE workout_exercises ADD CONSTRAINT fk_workout_exercises_exercise_ref FOREIGN KEY (exercise_id) REFERENCES exercises (id);
ALTER TABLE workout_exercises ADD CONSTRAINT ck_workout_exercises_load CHECK (
    (load_value IS NULL) = (load_unit IS NULL)
    AND (load_unit IS NULL OR load_unit IN ('KG', 'LB'))
    AND (load_value IS NULL OR (load_value > 0 AND load_value <= CASE WHEN load_unit = 'LB' THEN 2200 ELSE 1000 END)));

CREATE FUNCTION workout_exercises_owner_guard() RETURNS trigger
    LANGUAGE plpgsql SET search_path FROM CURRENT AS $$
DECLARE
    w_personal BIGINT;
    w_owner    BIGINT;
    e_slug     VARCHAR(80);
    e_owner    BIGINT;
BEGIN
    SELECT personal_id, owner_user_id INTO w_personal, w_owner FROM workouts WHERE id = NEW.workout_id;
    IF NOT FOUND THEN
        RETURN NEW; -- a FK de existência recusa
    END IF;
    -- Item sem personal em treino prescrito: a FK composta (MATCH SIMPLE) não confere, então o trigger recusa.
    -- (personal informado e diferente do treino continua recusado pela FK composta fk_workout_exercises_workout.)
    IF NEW.personal_id IS NULL AND w_personal IS NOT NULL THEN
        RAISE EXCEPTION 'workout_exercises: o item precisa do mesmo personal do treino %', NEW.workout_id USING ERRCODE = '23514';
    END IF;
    IF w_personal IS NULL THEN
        SELECT catalog_slug, owner_user_id INTO e_slug, e_owner FROM exercises WHERE id = NEW.exercise_id;
        IF FOUND AND e_slug IS NULL AND e_owner IS DISTINCT FROM w_owner THEN
            RAISE EXCEPTION 'workout_exercises: treino independente % só usa exercícios do catálogo ou do titular', NEW.workout_id
                USING ERRCODE = '23514';
        END IF;
    END IF;
    RETURN NEW;
END $$;
CREATE TRIGGER tr_workout_exercises_owner_guard BEFORE INSERT OR UPDATE ON workout_exercises
    FOR EACH ROW EXECUTE FUNCTION workout_exercises_owner_guard();

-- ================================================================ execuções: titular, snapshot do treino e cancelamento
ALTER TABLE workout_executions ADD COLUMN owner_user_id BIGINT;
ALTER TABLE workout_executions ADD COLUMN workout_name VARCHAR(120);
ALTER TABLE workout_executions ADD COLUMN workout_origin VARCHAR(12);
ALTER TABLE workout_executions ADD COLUMN workout_author_user_id BIGINT;
ALTER TABLE workout_executions ADD COLUMN workout_description VARCHAR(1000);
-- TRUE = execução anterior à v0.1.2: o nome guardado é o do treino no momento desta migration (não havia snapshot).
ALTER TABLE workout_executions ADD COLUMN snapshot_backfilled BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE workout_executions ADD COLUMN cancelled_at TIMESTAMP WITH TIME ZONE;
ALTER TABLE workout_executions ADD COLUMN updated_at TIMESTAMP WITH TIME ZONE;

UPDATE workout_executions e
SET owner_user_id = w.owner_user_id, workout_name = w.name, workout_origin = w.origin,
    workout_author_user_id = w.author_user_id, snapshot_backfilled = TRUE
FROM workouts w
WHERE w.id = e.workout_id;

ALTER TABLE workout_executions ALTER COLUMN owner_user_id SET NOT NULL;
ALTER TABLE workout_executions ALTER COLUMN workout_name SET NOT NULL;
ALTER TABLE workout_executions ALTER COLUMN workout_origin SET NOT NULL;
ALTER TABLE workout_executions ALTER COLUMN workout_author_user_id SET NOT NULL;
ALTER TABLE workout_executions ADD CONSTRAINT fk_workout_executions_owner
    FOREIGN KEY (workout_id, owner_user_id) REFERENCES workouts (id, owner_user_id);
ALTER TABLE workout_executions ADD CONSTRAINT fk_workout_executions_author FOREIGN KEY (workout_author_user_id) REFERENCES users (id);
ALTER TABLE workout_executions ADD CONSTRAINT ck_workout_executions_origin CHECK (workout_origin IN ('PRESCRIBED', 'INDEPENDENT'));
ALTER TABLE workout_executions DROP CONSTRAINT ck_workout_executions_status;
ALTER TABLE workout_executions ADD CONSTRAINT ck_workout_executions_status CHECK (status IN ('IN_PROGRESS', 'COMPLETED', 'CANCELLED'));
ALTER TABLE workout_executions ADD CONSTRAINT ck_workout_executions_cancelled CHECK ((status = 'CANCELLED') = (cancelled_at IS NOT NULL));
CREATE INDEX ix_workout_executions_owner ON workout_executions (owner_user_id, status, completed_at DESC);

-- ================================================================ exercícios da execução: prescrição completa e "pular"
ALTER TABLE execution_exercises ADD COLUMN equipment VARCHAR(60);
ALTER TABLE execution_exercises ADD COLUMN prescribed_load_value NUMERIC(6, 2);
ALTER TABLE execution_exercises ADD COLUMN prescribed_load_unit VARCHAR(2);
ALTER TABLE execution_exercises ADD COLUMN prescribed_notes VARCHAR(300);
ALTER TABLE execution_exercises ADD COLUMN skipped_at TIMESTAMP WITH TIME ZONE;
ALTER TABLE execution_exercises ADD CONSTRAINT ck_execution_exercises_prescribed_load CHECK (
    (prescribed_load_value IS NULL) = (prescribed_load_unit IS NULL)
    AND (prescribed_load_unit IS NULL OR prescribed_load_unit IN ('KG', 'LB')));
ALTER TABLE execution_exercises ADD CONSTRAINT ck_execution_exercises_skipped CHECK (skipped_at IS NULL OR completed_at IS NULL);

-- ================================================================ séries registradas (uma linha por série)
CREATE TABLE execution_sets (
    id                    BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
    execution_exercise_id BIGINT  NOT NULL,
    set_number            INTEGER NOT NULL,
    planned_reps          INTEGER,
    performed_reps        INTEGER NOT NULL,
    -- NULL = carga não informada; NONE = sem carga adicional; WEIGHT = carga registrada (valor + unidade originais)
    load_type             VARCHAR(10),
    load_value            NUMERIC(6, 2),
    load_unit             VARCHAR(2),
    rpe                   NUMERIC(3, 1),
    rir                   INTEGER,
    recorded_at           TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at            TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_execution_sets_exercise FOREIGN KEY (execution_exercise_id) REFERENCES execution_exercises (id) ON DELETE CASCADE,
    CONSTRAINT uk_execution_sets_number UNIQUE (execution_exercise_id, set_number),
    CONSTRAINT ck_execution_sets_number CHECK (set_number BETWEEN 1 AND 50),
    CONSTRAINT ck_execution_sets_planned CHECK (planned_reps IS NULL OR planned_reps BETWEEN 1 AND 500),
    CONSTRAINT ck_execution_sets_reps CHECK (performed_reps BETWEEN 1 AND 500),
    CONSTRAINT ck_execution_sets_load CHECK (
        (load_type IS NULL AND load_value IS NULL AND load_unit IS NULL)
     OR (load_type = 'NONE' AND load_value IS NULL AND load_unit IS NULL)
     OR (load_type = 'WEIGHT' AND load_value > 0 AND load_unit IN ('KG', 'LB')
         AND load_value <= CASE WHEN load_unit = 'LB' THEN 2200 ELSE 1000 END)),
    CONSTRAINT ck_execution_sets_rpe CHECK (rpe IS NULL OR (rpe BETWEEN 1 AND 10 AND rpe * 2 = trunc(rpe * 2))),
    CONSTRAINT ck_execution_sets_rir CHECK (rir IS NULL OR rir BETWEEN 0 AND 10)
);

-- Séries das execuções anteriores, derivadas das repetições registradas. Sem carga: ela nunca foi informada.
INSERT INTO execution_sets (execution_exercise_id, set_number, planned_reps, performed_reps, recorded_at, updated_at)
SELECT x.id, t.ord, CASE WHEN t.ord <= x.prescribed_sets THEN x.prescribed_reps END, t.reps, x.completed_at, x.completed_at
FROM execution_exercises x
CROSS JOIN LATERAL unnest(x.performed_reps) WITH ORDINALITY AS t(reps, ord)
WHERE x.performed_reps IS NOT NULL;

-- ================================================================ correções auditadas de execuções concluídas
CREATE TABLE execution_corrections (
    id                    BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
    execution_id          BIGINT       NOT NULL,
    execution_exercise_id BIGINT       NOT NULL,
    set_number            INTEGER,
    previous_value        JSONB        NOT NULL,
    new_value             JSONB        NOT NULL,
    reason                VARCHAR(300) NOT NULL,
    corrected_by          BIGINT       NOT NULL,
    corrected_at          TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    -- Sem CASCADE: a correção acompanha o registro corrigido.
    CONSTRAINT fk_execution_corrections_execution FOREIGN KEY (execution_id) REFERENCES workout_executions (id),
    CONSTRAINT fk_execution_corrections_exercise FOREIGN KEY (execution_exercise_id) REFERENCES execution_exercises (id),
    CONSTRAINT fk_execution_corrections_by FOREIGN KEY (corrected_by) REFERENCES users (id),
    CONSTRAINT ck_execution_corrections_reason CHECK (length(btrim(reason)) >= 3),
    CONSTRAINT ck_execution_corrections_values CHECK (jsonb_typeof(previous_value) = 'object' AND jsonb_typeof(new_value) = 'object')
);
CREATE INDEX ix_execution_corrections_execution ON execution_corrections (execution_id, corrected_at);

-- ================================================================ trilha de auditoria do treino (somente inclusão)
-- Referências a treino/execução/vínculo sem FK: a trilha sobrevive à exclusão permitida de um treino sem histórico.
-- details guarda só metadados (nomes de treino, campos alterados), nunca anamnese, credenciais ou medidas.
CREATE TABLE training_audit_events (
    id              BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
    subject_user_id BIGINT      NOT NULL,
    actor_user_id   BIGINT      NOT NULL,
    action          VARCHAR(30) NOT NULL,
    workout_id      BIGINT,
    execution_id    BIGINT,
    link_id         BIGINT,
    details         JSONB,
    occurred_at     TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_training_audit_subject FOREIGN KEY (subject_user_id) REFERENCES users (id),
    CONSTRAINT fk_training_audit_actor FOREIGN KEY (actor_user_id) REFERENCES users (id),
    CONSTRAINT ck_training_audit_action CHECK (action IN (
        'WORKOUT_CREATED', 'WORKOUT_UPDATED', 'WORKOUT_DUPLICATED', 'WORKOUT_ARCHIVED', 'WORKOUT_RESTORED', 'WORKOUT_DELETED',
        'EXECUTION_COMPLETED', 'EXECUTION_CANCELLED', 'EXECUTION_CORRECTED',
        'EXERCISE_CREATED', 'EXERCISE_UPDATED', 'EXERCISE_ARCHIVED',
        'PERMISSIONS_CHANGED', 'LINK_ENDED', 'DATA_EXPORTED')),
    CONSTRAINT ck_training_audit_details CHECK (details IS NULL OR jsonb_typeof(details) = 'object')
);
CREATE INDEX ix_training_audit_subject ON training_audit_events (subject_user_id, occurred_at DESC);

-- Correções e eventos não são reescritos. (DELETE continua possível para atender um pedido de exclusão do titular.)
CREATE FUNCTION training_records_immutable() RETURNS trigger
    LANGUAGE plpgsql SET search_path FROM CURRENT AS $$
BEGIN
    RAISE EXCEPTION '%: registros de auditoria não podem ser alterados', TG_TABLE_NAME USING ERRCODE = '23514';
END $$;
CREATE TRIGGER tr_execution_corrections_immutable BEFORE UPDATE ON execution_corrections
    FOR EACH ROW EXECUTE FUNCTION training_records_immutable();
CREATE TRIGGER tr_training_audit_events_immutable BEFORE UPDATE ON training_audit_events
    FOR EACH ROW EXECUTE FUNCTION training_records_immutable();

-- ================================================================ catálogo global (fonte: src/data/exercise-catalog.json, v2)
-- Disponível em qualquer instalação (não depende do seed de demonstração). Uma linha por exercício, para todos.
INSERT INTO exercises (catalog_slug, name, muscle_group, equipment, description) VALUES
    ('supino-reto-com-barra', 'Supino reto com barra', 'Peito', 'Barra', 'Empurrar a barra a partir do peito, deitado no banco reto.'),
    ('supino-inclinado-com-halteres', 'Supino inclinado com halteres', 'Peito', 'Halteres', 'Empurrar os halteres no banco inclinado, com ênfase na parte superior do peito.'),
    ('crucifixo-com-halteres', 'Crucifixo com halteres', 'Peito', 'Halteres', 'Abertura e fechamento dos braços deitado, com cotovelos levemente flexionados.'),
    ('flexao-de-bracos', 'Flexão de braços', 'Peito', 'Peso corporal', 'Empurrar o próprio corpo a partir do chão, com o tronco alinhado.'),
    ('crossover-na-polia', 'Crossover na polia', 'Peito', 'Polia', 'Adução dos braços com cabos, cruzando à frente do corpo.'),
    ('supino-declinado-com-barra', 'Supino declinado com barra', 'Peito', 'Barra', 'Empurrar a barra deitado no banco declinado, com ênfase na parte inferior do peito.'),
    ('supino-na-maquina', 'Supino na máquina', 'Peito', 'Máquina', 'Empurrar as alças da máquina à frente do peito, sentado, com trajetória guiada.'),
    ('peck-deck', 'Peck deck', 'Peito', 'Máquina', 'Aproximar os braços à frente do corpo na máquina, sentado, com cotovelos levemente flexionados.'),
    ('flexao-inclinada', 'Flexão inclinada', 'Peito', 'Peso corporal', 'Flexão de braços com as mãos apoiadas em um banco ou superfície elevada, mais leve que a flexão no chão.'),
    ('flexao-diamante', 'Flexão diamante', 'Peito', 'Peso corporal', 'Flexão com as mãos juntas sob o peito, formando um losango com polegares e indicadores; exige mais do tríceps.'),
    ('puxada-alta', 'Puxada alta', 'Costas', 'Polia', 'Puxar a barra da polia alta em direção ao peito, sentado.'),
    ('remada-curvada', 'Remada curvada', 'Costas', 'Barra', 'Puxar a barra em direção ao abdômen com o tronco inclinado à frente.'),
    ('remada-baixa', 'Remada baixa', 'Costas', 'Polia', 'Puxar o cabo em direção ao abdômen, sentado, com tronco estável.'),
    ('barra-fixa', 'Barra fixa', 'Costas', 'Barra fixa', 'Elevar o próprio corpo pendurado na barra até o queixo passar dela.'),
    ('remada-unilateral-com-halter', 'Remada unilateral com halter', 'Costas', 'Halteres', 'Puxar um halter de cada vez com apoio no banco.'),
    ('remada-cavalinho', 'Remada cavalinho', 'Costas', 'Barra', 'Puxar a barra (barra T ou com uma das pontas presa) em direção ao abdômen, com o tronco inclinado.'),
    ('pullover-com-halter', 'Pullover com halter', 'Costas', 'Halteres', 'Levar um halter de cima do peito para trás da cabeça e de volta, deitado, com os braços quase estendidos.'),
    ('puxada-com-pegada-supinada', 'Puxada com pegada supinada', 'Costas', 'Polia', 'Puxar a barra da polia alta até o peito com as palmas das mãos voltadas para você.'),
    ('remada-articulada', 'Remada articulada', 'Costas', 'Máquina', 'Puxar as alças da máquina de remada em direção ao tronco, com apoio no peito.'),
    ('face-pull', 'Face pull', 'Costas', 'Polia', 'Puxar a corda da polia em direção ao rosto, abrindo os cotovelos; trabalha parte posterior do ombro e parte alta das costas.'),
    ('agachamento-livre', 'Agachamento livre', 'Pernas', 'Barra', 'Flexão de quadril e joelhos com a barra apoiada nas costas.'),
    ('leg-press-45', 'Leg press 45°', 'Pernas', 'Máquina', 'Empurrar a plataforma inclinada com os pés, com as costas apoiadas.'),
    ('cadeira-extensora', 'Cadeira extensora', 'Pernas', 'Máquina', 'Extensão dos joelhos sentado, com ênfase no quadríceps.'),
    ('mesa-flexora', 'Mesa flexora', 'Pernas', 'Máquina', 'Flexão dos joelhos deitado, com ênfase na parte posterior da coxa.'),
    ('afundo', 'Afundo', 'Pernas', 'Halteres', 'Passo à frente com flexão das duas pernas, alternando os lados.'),
    ('elevacao-de-panturrilhas', 'Elevação de panturrilhas', 'Pernas', 'Peso corporal', 'Subir na ponta dos pés e descer controlando.'),
    ('stiff', 'Stiff', 'Pernas', 'Barra', 'Flexão do quadril com joelhos quase estendidos, ênfase na parte posterior.'),
    ('elevacao-pelvica', 'Elevação pélvica', 'Pernas', 'Barra', 'Elevar o quadril com as costas apoiadas no banco, ênfase nos glúteos.'),
    ('agachamento-sumo', 'Agachamento sumô', 'Pernas', 'Halteres', 'Agachamento com os pés afastados além dos ombros e as pontas voltadas para fora, segurando um halter à frente.'),
    ('agachamento-bulgaro', 'Agachamento búlgaro', 'Pernas', 'Halteres', 'Agachamento unilateral com o pé de trás apoiado em um banco.'),
    ('cadeira-abdutora', 'Cadeira abdutora', 'Pernas', 'Máquina', 'Afastar as pernas contra a resistência da máquina, sentado; trabalha a lateral do quadril e glúteos.'),
    ('cadeira-adutora', 'Cadeira adutora', 'Pernas', 'Máquina', 'Aproximar as pernas contra a resistência da máquina, sentado; trabalha a parte interna das coxas.'),
    ('gluteo-na-polia', 'Glúteo na polia', 'Pernas', 'Polia', 'Estender o quadril levando a perna para trás com o cabo preso ao tornozelo.'),
    ('flexao-nordica', 'Flexão nórdica', 'Pernas', 'Peso corporal', 'De joelhos com os calcanhares presos, inclinar o corpo à frente controlando com a parte posterior das coxas.'),
    ('panturrilha-sentada', 'Panturrilha sentada', 'Pernas', 'Máquina', 'Elevar os calcanhares sentado, com a almofada da máquina sobre os joelhos.'),
    ('desenvolvimento-com-halteres', 'Desenvolvimento com halteres', 'Ombros', 'Halteres', 'Empurrar os halteres acima da cabeça, sentado ou em pé.'),
    ('elevacao-lateral', 'Elevação lateral', 'Ombros', 'Halteres', 'Elevar os braços lateralmente até a altura dos ombros.'),
    ('elevacao-frontal', 'Elevação frontal', 'Ombros', 'Halteres', 'Elevar os braços à frente do corpo até a altura dos ombros.'),
    ('crucifixo-inverso', 'Crucifixo inverso', 'Ombros', 'Halteres', 'Abertura dos braços com o tronco inclinado, ênfase na parte posterior do ombro.'),
    ('desenvolvimento-militar', 'Desenvolvimento militar', 'Ombros', 'Barra', 'Empurrar a barra da altura dos ombros até acima da cabeça, em pé.'),
    ('elevacao-lateral-na-polia', 'Elevação lateral na polia', 'Ombros', 'Polia', 'Elevar o braço lateralmente puxando o cabo da polia baixa.'),
    ('desenvolvimento-arnold', 'Desenvolvimento Arnold', 'Ombros', 'Halteres', 'Desenvolvimento com halteres girando as palmas de frente para você até ficarem voltadas para a frente.'),
    ('rosca-direta', 'Rosca direta', 'Braços', 'Barra', 'Flexão dos cotovelos segurando a barra com as palmas para cima.'),
    ('rosca-martelo', 'Rosca martelo', 'Braços', 'Halteres', 'Flexão dos cotovelos com as palmas voltadas uma para a outra.'),
    ('triceps-na-polia', 'Tríceps na polia', 'Braços', 'Polia', 'Extensão dos cotovelos empurrando o cabo para baixo.'),
    ('triceps-frances', 'Tríceps francês', 'Braços', 'Halteres', 'Extensão dos cotovelos com o halter atrás da cabeça.'),
    ('rosca-concentrada', 'Rosca concentrada', 'Braços', 'Halteres', 'Flexão do cotovelo sentado, com o braço apoiado na parte interna da coxa.'),
    ('rosca-scott', 'Rosca Scott', 'Braços', 'Barra', 'Flexão dos cotovelos com os braços apoiados no banco Scott.'),
    ('rosca-inversa', 'Rosca inversa', 'Braços', 'Barra', 'Flexão dos cotovelos com as palmas voltadas para baixo; trabalha também os antebraços.'),
    ('triceps-testa', 'Tríceps testa', 'Braços', 'Barra', 'Extensão dos cotovelos deitado, descendo a barra em direção à testa.'),
    ('mergulho-em-banco', 'Mergulho em banco', 'Braços', 'Banco', 'Descer e subir o corpo com as mãos apoiadas na borda de um banco atrás de você.'),
    ('prancha-abdominal', 'Prancha abdominal', 'Core', 'Peso corporal', 'Sustentar o corpo alinhado apoiado nos antebraços.'),
    ('abdominal-tradicional', 'Abdominal tradicional', 'Core', 'Peso corporal', 'Flexão do tronco deitado, aproximando costelas e quadril.'),
    ('elevacao-de-pernas', 'Elevação de pernas', 'Core', 'Peso corporal', 'Elevar as pernas estendidas deitado, controlando a descida.'),
    ('prancha-lateral', 'Prancha lateral', 'Core', 'Peso corporal', 'Sustentar o corpo de lado apoiado em um antebraço.'),
    ('abdominal-bicicleta', 'Abdominal bicicleta', 'Core', 'Peso corporal', 'Deitado, alternar a aproximação do cotovelo ao joelho oposto enquanto as pernas pedalam no ar.'),
    ('abdominal-infra', 'Abdominal infra', 'Core', 'Peso corporal', 'Deitado, levar os joelhos em direção ao peito tirando levemente o quadril do chão.'),
    ('abdominal-obliquo', 'Abdominal oblíquo', 'Core', 'Peso corporal', 'Flexão do tronco com rotação, aproximando o ombro do joelho oposto.'),
    ('abdominal-na-polia', 'Abdominal na polia', 'Core', 'Polia', 'Ajoelhado, flexionar o tronco puxando a corda da polia alta para baixo.'),
    ('dead-bug', 'Dead bug', 'Core', 'Peso corporal', 'Deitado de costas, estender braço e perna opostos mantendo a lombar apoiada no chão.'),
    ('prancha-com-elevacao-alternada', 'Prancha com elevação alternada', 'Core', 'Peso corporal', 'Na prancha, elevar alternadamente um braço ou uma perna sem deixar o quadril girar.'),
    ('russian-twist', 'Russian twist', 'Core', 'Peso corporal', 'Sentado com o tronco inclinado para trás, girar o tronco de um lado para o outro.'),
    ('polichinelo', 'Polichinelo', 'Cardio', 'Peso corporal', 'Saltos abrindo e fechando braços e pernas em ritmo contínuo.'),
    ('burpee', 'Burpee', 'Cardio', 'Peso corporal', 'Sequência de agachar, apoiar no chão, estender as pernas e saltar.'),
    ('corrida-na-esteira', 'Corrida na esteira', 'Cardio', 'Esteira', 'Corrida contínua ou intervalada na esteira.'),
    ('bicicleta-ergometrica', 'Bicicleta ergométrica', 'Cardio', 'Bicicleta ergométrica', 'Pedalar na bicicleta ergométrica em ritmo contínuo ou intervalado.'),
    ('eliptico', 'Elíptico', 'Cardio', 'Elíptico', 'Movimento contínuo de passada no aparelho elíptico, com baixo impacto nas articulações.'),
    ('caminhada', 'Caminhada', 'Cardio', 'Peso corporal', 'Caminhada em ritmo contínuo, ao ar livre ou na esteira.'),
    ('subida-no-step', 'Subida no step', 'Cardio', 'Step', 'Subir e descer de uma plataforma (step) alternando as pernas, em ritmo contínuo.');

package br.com.stepup.db;

import br.com.stepup.common.db.StudentEmailConflictGuard;
import br.com.stepup.common.db.StudentEmailConflictGuard.Conflict;
import br.com.stepup.support.IntegrationTest;
import org.flywaydb.core.Flyway;
import org.flywaydb.core.api.configuration.FluentConfiguration;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;

import javax.sql.DataSource;
import java.sql.Connection;
import java.sql.SQLException;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.assertj.core.api.Assertions.tuple;

/**
 * Banco EXISTENTE evoluindo até a versão atual (plano S2-D02: "sem reset manual").
 * Cada teste usa um schema próprio no mesmo PostgreSQL: aplica as migrations até uma versão
 * antiga, grava dados no formato daquela época e então roda o Flyway até o fim, com o mesmo
 * guard que a aplicação registra. Nada é recriado nem apagado para o teste passar.
 */
@IntegrationTest
class MigrationUpgradeIntegrationTest {

    private static final String LATEST = "14";

    @Autowired
    DataSource dataSource;

    @Autowired
    JdbcTemplate jdbc;

    private final List<String> schemas = new ArrayList<>();

    @AfterEach
    void dropSchemas() {
        schemas.forEach(s -> jdbc.execute("DROP SCHEMA IF EXISTS " + s + " CASCADE"));
    }

    // ================================================================ V2 -> atual (V3)

    @Test
    void v2ComEmailsConflitantes_verificacaoLista_guardAbortaSemAlterarNada_eMigraAposCorrecao() throws SQLException {
        String s = schemaAt("2");
        long personalA = insert("INSERT INTO %s.users (name, email, password_hash, role) "
                + "VALUES ('Personal A', 'personal.a@mail.com', 'x', 'PERSONAL') RETURNING id", s);
        long personalB = insert("INSERT INTO %s.users (name, email, password_hash, role) "
                + "VALUES ('Personal B', 'personal.b@mail.com', 'x', 'PERSONAL') RETURNING id", s);
        // Cenário permitido pela V2: e-mail único só por personal.
        long anaDeA = legacyStudent(s, personalA, "Ana (personal A)", "ana@mail.com");
        long anaDeB = legacyStudent(s, personalB, "Ana (personal B)", " ANA@Mail.com");
        long carla = legacyStudent(s, personalB, "Carla", "Personal.A@mail.com"); // e-mail de um personal
        long bruno = legacyStudent(s, personalA, "Bruno", "bruno@mail.com");      // sem conflito

        // 1) Verificação prévia lista exatamente os conflitos
        assertThat(conflicts(s))
                .extracting(Conflict::type, Conflict::table, Conflict::recordId)
                .containsExactlyInAnyOrder(
                        tuple("ALUNOS_COM_MESMO_EMAIL", "students", anaDeA),
                        tuple("ALUNOS_COM_MESMO_EMAIL", "students", anaDeB),
                        tuple("ALUNO_COM_EMAIL_DE_USUARIO", "students", carla));

        // 2) Migrar aborta ANTES da V3, com a lista na mensagem
        assertThatThrownBy(() -> flyway(s).migrate())
                .hasStackTraceContaining("V3 NÃO aplicada")
                .hasStackTraceContaining("students.id=" + anaDeA)
                .hasStackTraceContaining("students.id=" + anaDeB)
                .hasStackTraceContaining("students.id=" + carla);

        // ... e nada mudou: versão 2, alunos intactos, nenhuma conta criada, nenhum aluno excluído
        assertThat(currentVersion(s)).isEqualTo("2");
        assertThat(count("%s.students", s)).isEqualTo(4);
        assertThat(count("%s.users", s)).isEqualTo(2);
        assertThat(jdbc.queryForObject("SELECT email FROM " + s + ".students WHERE id = ?", String.class, anaDeB))
                .isEqualTo(" ANA@Mail.com");

        // 3) Correção dos dados — decisão da equipe/personal (aqui: e-mails reais confirmados com os alunos)
        jdbc.update("UPDATE " + s + ".students SET email = 'ana.silva@mail.com' WHERE id = ?", anaDeB);
        jdbc.update("UPDATE " + s + ".students SET email = 'carla@mail.com' WHERE id = ?", carla);
        assertThat(conflicts(s)).isEmpty();

        // 4) Mesma operação de antes, sem repair/reset: agora vai até a última versão
        flyway(s).migrate();
        assertThat(currentVersion(s)).isEqualTo(LATEST);
        assertThat(linkedEmails(s)).containsExactlyInAnyOrderEntriesOf(Map.of(
                anaDeA, "ana@mail.com", anaDeB, "ana.silva@mail.com", carla, "carla@mail.com", bruno, "bruno@mail.com"));
    }

    @Test
    void v2ComUsuariosQueSoDiferemEmMaiusculas_tambemEListadoEBloqueado() throws SQLException {
        String s = schemaAt("2");
        long a = insert("INSERT INTO %s.users (name, email, password_hash, role) "
                + "VALUES ('Joao', 'joao@mail.com', 'x', 'PERSONAL') RETURNING id", s);
        long b = insert("INSERT INTO %s.users (name, email, password_hash, role) "
                + "VALUES ('Joao 2', 'JOAO@mail.com', 'x', 'PERSONAL') RETURNING id", s);

        assertThat(conflicts(s)).extracting(Conflict::type, Conflict::recordId)
                .containsExactlyInAnyOrder(tuple("USUARIOS_COM_MESMO_EMAIL", a), tuple("USUARIOS_COM_MESMO_EMAIL", b));
        assertThatThrownBy(() -> flyway(s).migrate()).hasStackTraceContaining("V3 NÃO aplicada");
        assertThat(currentVersion(s)).isEqualTo("2");
    }

    @Test
    void v2ComDadosValidos_evoluiAteAVersaoAtualSemResetManual() throws SQLException {
        String s = schemaAt("2");
        long personal = insert("INSERT INTO %s.users (name, email, password_hash, role) "
                + "VALUES ('P', 'Personal@Mail.com', 'x', 'PERSONAL') RETURNING id", s);
        long ana = legacyStudent(s, personal, "Ana", "ANA@mail.com");
        long bia = legacyStudent(s, personal, "Bia", "bia@mail.com");
        assertThat(conflicts(s)).isEmpty();

        flyway(s).migrate();

        assertThat(currentVersion(s)).isEqualTo(LATEST);
        Map<String, Object> row = jdbc.queryForMap("SELECT u.name, u.email, u.role, u.password_hash, u.active, "
                + "s.active AS s_active, s.personal_id FROM " + s + ".students s JOIN " + s + ".users u ON u.id = s.user_id "
                + "WHERE s.id = ?", ana);
        assertThat(row).containsEntry("name", "Ana").containsEntry("email", "ana@mail.com")
                .containsEntry("role", "STUDENT").containsEntry("password_hash", "!") // sem login até o personal definir senha
                .containsEntry("active", true).containsEntry("s_active", true).containsEntry("personal_id", personal);
        assertThat(linkedEmails(s)).containsOnlyKeys(ana, bia);
        assertThat(jdbc.queryForObject("SELECT email FROM " + s + ".users WHERE id = ?", String.class, personal))
                .isEqualTo("personal@mail.com");

        // V8: contas antigas ganham @username derivado do e-mail ("personal" é reservado → "personal.user")
        assertThat(jdbc.queryForList("SELECT username FROM " + s + ".users ORDER BY id", String.class))
                .containsExactly("personal.user", "ana", "bia");
        // V9: vínculos antigos (criados pelo personal) mantêm ver/editar a ficha; cada aluno ganha ficha vazia
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM " + s + ".students WHERE origin = 'CREATED' "
                + "AND can_view_measurements AND can_edit_measurements", Long.class)).isEqualTo(2);
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM " + s + ".student_profiles", Long.class)).isEqualTo(2);

        // o schema evoluído aceita o fluxo novo (exercício → treino → item → conclusão)
        long exercise = insert("INSERT INTO %s.exercises (personal_id, name) VALUES (" + personal + ", 'E') RETURNING id", s);
        long workout = insert("INSERT INTO %s.workouts (personal_id, student_id, name) VALUES ("
                + personal + ", " + ana + ", 'W') RETURNING id", s);
        jdbc.update("INSERT INTO " + s + ".workout_exercises (workout_id, exercise_id, personal_id, position, sets, repetitions) "
                + "VALUES (?, ?, ?, 1, 3, 10)", workout, exercise, personal);
        jdbc.update("INSERT INTO " + s + ".workout_sessions (workout_id, request_id) VALUES (?, ?)", workout, UUID.randomUUID());
    }

    // ================================================================ V5 -> atual (V6 e V7)

    @Test
    void v5ComItemDeOutroPersonal_V6AbortaListando_eMigraAposCorrecao() {
        String s = schemaAt("5");
        long personalA = personal(s, "a");
        long personalB = personal(s, "b");
        long workoutOfA = workoutV5(s, personalA);
        long exerciseOfA = insert("INSERT INTO %s.exercises (personal_id, name) VALUES (" + personalA + ", 'A') RETURNING id", s);
        long exerciseOfB = insert("INSERT INTO %s.exercises (personal_id, name) VALUES (" + personalB + ", 'B') RETURNING id", s);
        long ok = itemV5(s, workoutOfA, exerciseOfA, 1);
        long bad = itemV5(s, workoutOfA, exerciseOfB, 2); // possível na V5 via SQL direto

        assertThatThrownBy(() -> flyway(s).migrate())
                .hasStackTraceContaining("V6 abortada")
                .hasStackTraceContaining("item " + bad + ":");
        assertThat(currentVersion(s)).isEqualTo("5");
        assertThat(count("%s.workout_exercises", s)).isEqualTo(2);

        // decisão do personal A: trocar pelo exercício equivalente dele
        jdbc.update("UPDATE " + s + ".workout_exercises SET exercise_id = ? WHERE id = ?", exerciseOfA, bad);
        flyway(s).migrate();

        assertThat(currentVersion(s)).isEqualTo(LATEST);
        assertThat(jdbc.queryForList("SELECT personal_id FROM " + s + ".workout_exercises WHERE id IN (?, ?)",
                Long.class, ok, bad)).containsOnly(personalA);
    }

    @Test
    void v5ComConclusoes_V7PreservaTodasEAtribuiChavesDistintas() {
        String s = schemaAt("5");
        long personal = personal(s, "p");
        long workout = workoutV5(s, personal);
        // duas conclusões no mesmo instante (ex.: duplo clique antes da V7): ficam as duas, como histórico
        jdbc.update("INSERT INTO " + s + ".workout_sessions (workout_id, completed_at) VALUES (?, '2026-09-01T10:00:00Z')", workout);
        jdbc.update("INSERT INTO " + s + ".workout_sessions (workout_id, completed_at) VALUES (?, '2026-09-01T10:00:00Z')", workout);
        jdbc.update("INSERT INTO " + s + ".workout_sessions (workout_id, completed_at) VALUES (?, '2026-09-03T10:00:00Z')", workout);

        flyway(s).migrate();

        assertThat(currentVersion(s)).isEqualTo(LATEST);
        List<Map<String, Object>> rows = jdbc.queryForList(
                "SELECT request_id FROM " + s + ".workout_sessions WHERE workout_id = ?", workout);
        assertThat(rows).hasSize(3);
        assertThat(rows).extracting(r -> r.get("request_id")).doesNotContainNull().doesNotHaveDuplicates();
    }

    // ================================================================ V11 -> V12 (anamnese e nutrição)

    @Test
    void v11ComVinculosSolicitacoesEMedidas_V12PreservaTudo_eNaoConcedeNadaNovo() {
        String s = schemaAt("11");
        long personalId = insert("INSERT INTO %s.users (name, email, username, password_hash, role) "
                + "VALUES ('P', 'p11@mail.com', 'p11', 'x', 'PERSONAL') RETURNING id", s);
        long aluno = insert("INSERT INTO %s.users (name, email, username, password_hash, role) "
                + "VALUES ('A', 'a11@mail.com', 'a11', 'x', 'STUDENT') RETURNING id", s);
        long link = insert("INSERT INTO %s.students (user_id, personal_id, origin, can_view_measurements, can_edit_measurements) "
                + "VALUES (" + aluno + ", " + personalId + ", 'CREATED', TRUE, TRUE) RETURNING id", s);
        insert("INSERT INTO %s.link_requests (personal_id, student_user_id, status, responded_at) "
                + "VALUES (" + personalId + ", " + aluno + ", 'ACCEPTED', now()) RETURNING id", s);
        insert("INSERT INTO %s.body_measurements (user_id, weight_kg, height_cm, recorded_by, source, request_id) "
                + "VALUES (" + aluno + ", 70.0, 170.0, " + personalId + ", 'PERSONAL', gen_random_uuid()) RETURNING id", s);

        flyway(s).migrate();

        assertThat(currentVersion(s)).isEqualTo(LATEST);
        // vínculo de treino: permissões da ficha preservadas; escopos da anamnese desligados
        assertThat(jdbc.queryForMap("SELECT can_view_measurements, can_edit_measurements, can_view_anamnesis_activity, "
                + "can_view_anamnesis_health, can_view_anamnesis_nutrition FROM " + s + ".students WHERE id = ?", link))
                .containsEntry("can_view_measurements", true).containsEntry("can_edit_measurements", true)
                .containsEntry("can_view_anamnesis_activity", false).containsEntry("can_view_anamnesis_health", false)
                .containsEntry("can_view_anamnesis_nutrition", false);
        // solicitações existentes = treino; medidas intactas; nenhuma anamnese criada
        assertThat(jdbc.queryForList("SELECT kind FROM " + s + ".link_requests", String.class)).containsExactly("TRAINING");
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM " + s + ".body_measurements WHERE user_id = ?", Long.class, aluno)).isEqualTo(1);
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM " + s + ".anamneses", Long.class)).isZero();
        // novo papel aceito; papel inválido continua recusado
        insert("INSERT INTO %s.users (name, email, username, password_hash, role) VALUES ('N', 'n12@mail.com', 'n12', 'x', 'NUTRITIONIST') RETURNING id", s);
        assertThatThrownBy(() -> insert("INSERT INTO %s.users (name, email, username, password_hash, role) "
                + "VALUES ('X', 'x12@mail.com', 'x12', 'x', 'ADMIN') RETURNING id", s)).hasStackTraceContaining("ck_users_role");
    }

    // ================================================================ V12 -> V13 (treino independente)

    @Test
    void v12ComTreinosConclusoesEExecucoes_V13PreservaTudo_preencheTitularEAutoria_eNaoInventaCarga() {
        String s = schemaAt("12");
        long personalId = insert("INSERT INTO %s.users (name, email, username, password_hash, role) "
                + "VALUES ('Paula', 'p12@mail.com', 'p12', 'x', 'PERSONAL') RETURNING id", s);
        long aluno = insert("INSERT INTO %s.users (name, email, username, password_hash, role) "
                + "VALUES ('Ana', 'a12@mail.com', 'a12', 'x', 'STUDENT') RETURNING id", s);
        long link = insert("INSERT INTO %s.students (user_id, personal_id, origin, can_view_measurements, can_edit_measurements, "
                + "can_view_anamnesis_health) VALUES (" + aluno + ", " + personalId + ", 'CREATED', TRUE, TRUE, TRUE) RETURNING id", s);
        long exercise = insert("INSERT INTO %s.exercises (personal_id, name, muscle_group) VALUES (" + personalId + ", 'Leg press', 'Pernas') RETURNING id", s);
        long workout = insert("INSERT INTO %s.workouts (personal_id, student_id, name) VALUES (" + personalId + ", " + link + ", 'Treino A') RETURNING id", s);
        jdbc.update("INSERT INTO " + s + ".workout_exercises (workout_id, exercise_id, personal_id, position, sets, repetitions, rest_seconds) "
                + "VALUES (?, ?, ?, 1, 3, 10, 60)", workout, exercise, personalId);
        // conclusão do contrato original (sem execução) + execução detalhada concluída + execução em andamento
        insert("INSERT INTO %s.workout_sessions (workout_id, request_id) VALUES (" + workout + ", gen_random_uuid()) RETURNING id", s);
        long session = insert("INSERT INTO %s.workout_sessions (workout_id, request_id) VALUES (" + workout + ", gen_random_uuid()) RETURNING id", s);
        long done = insert("INSERT INTO %s.workout_executions (workout_id, status, completed_at, session_id) "
                + "VALUES (" + workout + ", 'COMPLETED', now(), " + session + ") RETURNING id", s);
        long doneItem = insert("INSERT INTO %s.execution_exercises (execution_id, position, exercise_id, exercise_name, muscle_group, "
                + "prescribed_sets, prescribed_reps, prescribed_rest, performed_reps, note, completed_at) VALUES ("
                + done + ", 1, " + exercise + ", 'Leg press', 'Pernas', 3, 10, 60, '{10,9,8}', 'ok', now()) RETURNING id", s);
        long running = insert("INSERT INTO %s.workout_executions (workout_id, status) VALUES (" + workout + ", 'IN_PROGRESS') RETURNING id", s);
        insert("INSERT INTO %s.execution_exercises (execution_id, position, exercise_id, exercise_name, prescribed_sets, prescribed_reps) "
                + "VALUES (" + running + ", 1, " + exercise + ", 'Leg press', 3, 10) RETURNING id", s);

        flyway(s).migrate();

        assertThat(currentVersion(s)).isEqualTo(LATEST);
        // titular = usuário do vínculo; autor = personal; origem = prescrito (nada de personal/vínculo fictício)
        assertThat(jdbc.queryForMap("SELECT owner_user_id, author_user_id, origin, personal_id, student_id FROM " + s + ".workouts WHERE id = ?", workout))
                .containsEntry("owner_user_id", aluno).containsEntry("author_user_id", personalId).containsEntry("origin", "PRESCRIBED")
                .containsEntry("personal_id", personalId).containsEntry("student_id", link);
        assertThat(count("%s.students", s)).isEqualTo(1);
        // conclusões e execuções preservadas, com titular e snapshot do nome marcado como reconstruído
        assertThat(count("%s.workout_sessions", s)).isEqualTo(2);
        assertThat(jdbc.queryForList("SELECT owner_user_id, workout_name, workout_origin, workout_author_user_id, snapshot_backfilled, status "
                + "FROM " + s + ".workout_executions ORDER BY id"))
                .extracting(r -> r.get("owner_user_id"), r -> r.get("workout_name"), r -> r.get("workout_origin"),
                        r -> r.get("workout_author_user_id"), r -> r.get("snapshot_backfilled"), r -> r.get("status"))
                .containsExactly(tuple(aluno, "Treino A", "PRESCRIBED", personalId, true, "COMPLETED"),
                        tuple(aluno, "Treino A", "PRESCRIBED", personalId, true, "IN_PROGRESS"));
        // séries reconstruídas das repetições, SEM carga (desconhecida ≠ zero)
        assertThat(jdbc.queryForList("SELECT set_number, performed_reps, load_type, load_value, load_unit, rpe, rir FROM " + s
                + ".execution_sets WHERE execution_exercise_id = ? ORDER BY set_number", doneItem))
                .extracting(r -> r.get("set_number"), r -> r.get("performed_reps"), r -> r.get("load_type"), r -> r.get("load_value"),
                        r -> r.get("load_unit"), r -> r.get("rpe"), r -> r.get("rir"))
                .containsExactly(tuple(1, 10, null, null, null, null, null), tuple(2, 9, null, null, null, null, null),
                        tuple(3, 8, null, null, null, null, null));
        assertThat(count("%s.execution_sets", s)).isEqualTo(3); // pendente não ganha série
        assertThat(jdbc.queryForObject("SELECT load_value FROM " + s + ".workout_exercises WHERE workout_id = ?", Object.class, workout)).isNull();
        // permissões antigas intactas; as novas começam desligadas
        assertThat(jdbc.queryForMap("SELECT can_view_measurements, can_edit_measurements, can_view_anamnesis_health, "
                + "can_view_independent_workouts, can_view_training_history, can_view_training_metrics, can_view_anamnesis_history, "
                + "ended_at FROM " + s + ".students WHERE id = ?", link))
                .containsEntry("can_view_measurements", true).containsEntry("can_edit_measurements", true)
                .containsEntry("can_view_anamnesis_health", true)
                .containsEntry("can_view_independent_workouts", false).containsEntry("can_view_training_history", false)
                .containsEntry("can_view_training_metrics", false).containsEntry("can_view_anamnesis_history", false)
                .containsEntry("ended_at", null);
        // exercício do personal preservado; catálogo global criado uma vez, sem dono
        assertThat(jdbc.queryForMap("SELECT personal_id, owner_user_id, catalog_slug FROM " + s + ".exercises WHERE id = ?", exercise))
                .containsEntry("personal_id", personalId).containsEntry("owner_user_id", null).containsEntry("catalog_slug", null);
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM " + s + ".exercises WHERE catalog_slug IS NOT NULL "
                + "AND personal_id IS NULL AND owner_user_id IS NULL", Long.class)).isGreaterThanOrEqualTo(60);
        assertThat(count("%s.training_audit_events", s)).isZero();

        // o schema evoluído aceita um treino independente e recusa combinações inválidas
        long catalogEx = jdbc.queryForObject("SELECT id FROM " + s + ".exercises WHERE catalog_slug IS NOT NULL ORDER BY id LIMIT 1", Long.class);
        long own = insert("INSERT INTO %s.workouts (owner_user_id, author_user_id, origin, name) VALUES ("
                + aluno + ", " + aluno + ", 'INDEPENDENT', 'Meu treino') RETURNING id", s);
        jdbc.update("INSERT INTO " + s + ".workout_exercises (workout_id, exercise_id, position, sets, repetitions, load_value, load_unit) "
                + "VALUES (?, ?, 1, 3, 10, 40, 'KG')", own, catalogEx);
        assertThatThrownBy(() -> jdbc.update("INSERT INTO " + s + ".workout_exercises (workout_id, exercise_id, position, sets, repetitions) "
                + "VALUES (?, ?, 2, 3, 10)", own, exercise)).hasStackTraceContaining("catálogo ou do titular");
        assertThatThrownBy(() -> insert("INSERT INTO %s.workouts (owner_user_id, author_user_id, origin, personal_id, name) VALUES ("
                + aluno + ", " + aluno + ", 'INDEPENDENT', " + personalId + ", 'X') RETURNING id", s)).hasStackTraceContaining("ck_workouts_origin");
        assertThatThrownBy(() -> jdbc.update("UPDATE " + s + ".workouts SET author_user_id = ? WHERE id = ?", aluno, workout))
                .hasStackTraceContaining("não mudam");
        assertThatThrownBy(() -> jdbc.update("UPDATE " + s + ".exercises SET owner_user_id = ?, personal_id = NULL WHERE id = ?", aluno, exercise))
                .hasStackTraceContaining("não muda");
    }

    // ================================================================ V13 -> V14 (duração cronometrada da série)

    @Test
    void v13ComSeriesRegistradas_V14PreservaAsSeriesSemInventarDuracao_eLimitaOValor() {
        String s = schemaAt("12");
        long personalId = insert("INSERT INTO %s.users (name, email, username, password_hash, role) "
                + "VALUES ('Paula', 'p14@mail.com', 'p14', 'x', 'PERSONAL') RETURNING id", s);
        long aluno = insert("INSERT INTO %s.users (name, email, username, password_hash, role) "
                + "VALUES ('Ana', 'a14@mail.com', 'a14', 'x', 'STUDENT') RETURNING id", s);
        long link = insert("INSERT INTO %s.students (user_id, personal_id, origin, can_view_measurements, can_edit_measurements, "
                + "can_view_anamnesis_health) VALUES (" + aluno + ", " + personalId + ", 'CREATED', FALSE, FALSE, FALSE) RETURNING id", s);
        long exercise = insert("INSERT INTO %s.exercises (personal_id, name, muscle_group) VALUES (" + personalId + ", 'Supino', 'Peito') RETURNING id", s);
        long workout = insert("INSERT INTO %s.workouts (personal_id, student_id, name) VALUES (" + personalId + ", " + link + ", 'Treino A') RETURNING id", s);
        long session = insert("INSERT INTO %s.workout_sessions (workout_id, request_id) VALUES (" + workout + ", gen_random_uuid()) RETURNING id", s);
        long done = insert("INSERT INTO %s.workout_executions (workout_id, status, completed_at, session_id) "
                + "VALUES (" + workout + ", 'COMPLETED', now(), " + session + ") RETURNING id", s);
        long item = insert("INSERT INTO %s.execution_exercises (execution_id, position, exercise_id, exercise_name, muscle_group, "
                + "prescribed_sets, prescribed_reps, prescribed_rest, performed_reps, completed_at) VALUES ("
                + done + ", 1, " + exercise + ", 'Supino', 'Peito', 2, 10, 30, '{10,8}', now()) RETURNING id", s);
        // V13: as séries passam a existir (reconstruídas das repetições)
        config(s).target("13").load().migrate();
        assertThat(currentVersion(s)).isEqualTo("13");
        assertThat(count("%s.execution_sets", s)).isEqualTo(2);

        flyway(s).migrate();

        assertThat(currentVersion(s)).isEqualTo(LATEST);
        // séries antigas preservadas, sem duração inventada
        assertThat(jdbc.queryForList("SELECT performed_reps FROM " + s + ".execution_sets WHERE execution_exercise_id = ? ORDER BY set_number",
                Integer.class, item)).containsExactly(10, 8);
        assertThat(jdbc.queryForList("SELECT duration_seconds FROM " + s + ".execution_sets WHERE execution_exercise_id = ? ORDER BY set_number",
                Integer.class, item)).containsExactly((Integer) null, null);
        // valor medido aceito; zero, negativo e acima de 6 h recusados pelo banco
        jdbc.update("UPDATE " + s + ".execution_sets SET duration_seconds = 45 WHERE execution_exercise_id = ? AND set_number = 1", item);
        for (int invalid : new int[]{0, -5, 21601}) {
            assertThatThrownBy(() -> jdbc.update("UPDATE " + s + ".execution_sets SET duration_seconds = ? WHERE execution_exercise_id = ? AND set_number = 2",
                    invalid, item)).hasStackTraceContaining("ck_execution_sets_duration");
        }
        assertThat(jdbc.queryForObject("SELECT duration_seconds FROM " + s + ".execution_sets WHERE execution_exercise_id = ? AND set_number = 1",
                Integer.class, item)).isEqualTo(45);
    }

    // ================================================================ seed de desenvolvimento (profile dev)

    @Test
    void seedDev_emBancoComDados_naoSobrescreveContasAlheias_eEIdempotente() {
        String s = schemaAt(LATEST);
        // banco que já foi usado sem o profile dev: ids 1..3 ocupados por contas reais
        long real = insert("INSERT INTO %s.users (name, email, username, password_hash, role) "
                + "VALUES ('Real', 'real@mail.com', 'real', 'HASH-REAL', 'PERSONAL') RETURNING id", s);
        long outroReal = insert("INSERT INTO %s.users (name, email, username, password_hash, role) "
                + "VALUES ('Real 2', 'real2@mail.com', 'real2', 'HASH-REAL-2', 'STUDENT') RETURNING id", s);
        assertThat(real).isEqualTo(1);

        Flyway withSeed = config(s).locations("classpath:db/migration", "classpath:db/seed").load();
        withSeed.migrate();
        withSeed.migrate(); // segunda execução não pode duplicar nem falhar

        assertThat(jdbc.queryForList("SELECT password_hash FROM " + s + ".users WHERE id IN (?, ?) ORDER BY id",
                String.class, real, outroReal)).containsExactly("HASH-REAL", "HASH-REAL-2");
        // v0.1.1: + nutricionista demo (4 contas)
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM " + s + ".users WHERE email LIKE '%@stepup.dev'", Long.class))
                .isEqualTo(4);
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM " + s + ".nutritionist_profiles np JOIN " + s
                + ".users u ON u.id = np.user_id WHERE u.email = 'nutri@stepup.dev' AND u.role = 'NUTRITIONIST'", Long.class)).isEqualTo(1);
        assertThat(jdbc.queryForObject("SELECT p.email FROM " + s + ".students st "
                + "JOIN " + s + ".users a ON a.id = st.user_id JOIN " + s + ".users p ON p.id = st.personal_id "
                + "WHERE a.email = 'aluno@stepup.dev'", String.class)).isEqualTo("personal@stepup.dev");
    }

    // ================================================================ helpers

    private String schemaAt(String version) {
        String s = "upgrade_v" + version + "_" + UUID.randomUUID().toString().substring(0, 8);
        schemas.add(s);
        FluentConfiguration cfg = config(s).target(version);
        cfg.load().migrate();
        assertThat(currentVersion(s)).isEqualTo(version);
        return s;
    }

    /** Igual ao Flyway da aplicação: mesmas migrations e o guard da V3. */
    private Flyway flyway(String schema) {
        return config(schema).load();
    }

    private FluentConfiguration config(String schema) {
        return Flyway.configure()
                .dataSource(dataSource)
                .schemas(schema)
                .locations("classpath:db/migration")
                .callbacks(new StudentEmailConflictGuard());
    }

    private String currentVersion(String schema) {
        return flyway(schema).info().current().getVersion().getVersion();
    }

    private List<Conflict> conflicts(String schema) throws SQLException {
        try (Connection c = dataSource.getConnection()) {
            c.setSchema(schema);
            try {
                return StudentEmailConflictGuard.findConflicts(c);
            } finally {
                c.setSchema("public");
            }
        }
    }

    private Map<Long, String> linkedEmails(String s) {
        Map<Long, String> result = new java.util.HashMap<>();
        jdbc.query("SELECT st.id, u.email FROM " + s + ".students st JOIN " + s + ".users u ON u.id = st.user_id "
                + "WHERE u.role = 'STUDENT'", rs -> {
            result.put(rs.getLong(1), rs.getString(2));
        });
        return result;
    }

    private long legacyStudent(String s, long personalId, String name, String email) {
        return jdbc.queryForObject("INSERT INTO " + s + ".students (personal_id, name, email, created_at, updated_at) "
                + "VALUES (?, ?, ?, now(), now()) RETURNING id", Long.class, personalId, name, email);
    }

    private long personal(String s, String prefix) {
        return insert("INSERT INTO %s.users (name, email, password_hash, role) VALUES ('P', '"
                + prefix + "-" + UUID.randomUUID() + "@mail.com', 'x', 'PERSONAL') RETURNING id", s);
    }

    /** Treino no schema da V5 (aluno com login próprio já existe desde a V3). */
    private long workoutV5(String s, long personalId) {
        long studentUser = insert("INSERT INTO %s.users (name, email, password_hash, role) VALUES ('S', '"
                + UUID.randomUUID() + "@mail.com', 'x', 'STUDENT') RETURNING id", s);
        long student = insert("INSERT INTO %s.students (user_id, personal_id) VALUES ("
                + studentUser + ", " + personalId + ") RETURNING id", s);
        return insert("INSERT INTO %s.workouts (personal_id, student_id, name) VALUES ("
                + personalId + ", " + student + ", 'W') RETURNING id", s);
    }

    private long itemV5(String s, long workoutId, long exerciseId, int position) {
        return insert("INSERT INTO %s.workout_exercises (workout_id, exercise_id, position, sets, repetitions) VALUES ("
                + workoutId + ", " + exerciseId + ", " + position + ", 3, 10) RETURNING id", s);
    }

    private long insert(String sqlWithSchema, String schema) {
        return jdbc.queryForObject(sqlWithSchema.formatted(schema), Long.class);
    }

    private long count(String tableWithSchema, String schema) {
        return jdbc.queryForObject("SELECT COUNT(*) FROM " + tableWithSchema.formatted(schema), Long.class);
    }
}

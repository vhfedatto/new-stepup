package br.com.stepup.db;

import br.com.stepup.common.db.StudentEmailConflictGuard;
import br.com.stepup.support.IntegrationTest;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.jdbc.core.JdbcTemplate;

import java.util.Arrays;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/**
 * Confere o schema criado pelas migrations num PostgreSQL limpo. O simples fato de o contexto
 * subir já prova que as entidades batem com as tabelas (ddl-auto=validate).
 * Evolução a partir de versões antigas: {@link MigrationUpgradeIntegrationTest}.
 */
@IntegrationTest
class SchemaMigrationIntegrationTest {

    @Autowired
    JdbcTemplate jdbc;

    @Autowired
    Flyway flyway;

    // ------------------------------------------------------------------ migrations

    @Test
    void bancoLimpo_aplicaTodasAsMigrationsVersionadasEmOrdem() {
        List<String> versions = jdbc.queryForList(
                "SELECT version FROM flyway_schema_history WHERE success AND version IS NOT NULL ORDER BY installed_rank",
                String.class);
        assertThat(versions).containsExactly("1", "2", "3", "4", "5", "6", "7", "8", "9", "10", "11", "12", "13", "14");

        // Perfil test não carrega db/seed: nenhum usuário de demonstração.
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM users WHERE email LIKE '%@stepup.dev'", Long.class)).isZero();
    }

    @Test
    void flywayDaAplicacao_temOGuardDaV3Registrado() {
        assertThat(Arrays.asList(flyway.getConfiguration().getCallbacks()))
                .anyMatch(StudentEmailConflictGuard.class::isInstance);
    }

    @Test
    void timestamps_saoComFusoHorario() {
        List<Map<String, Object>> cols = jdbc.queryForList("""
                SELECT table_name, column_name, data_type FROM information_schema.columns
                WHERE table_schema = 'public' AND column_name IN ('created_at', 'updated_at', 'completed_at',
                    'started_at', 'responded_at', 'measured_at', 'permissions_updated_at', 'revised_at', 'discarded_at',
                    'linked_at', 'ended_at', 'draft_updated_at', 'first_completed_at', 'submitted_at', 'erased_at',
                    'cancelled_at', 'skipped_at', 'recorded_at', 'corrected_at', 'occurred_at')
                """);
        // V1–V7: users.created_at, students.created_at/updated_at, exercises, workouts, workout_sessions.completed_at
        // V9: students.permissions_updated_at, link_requests.created_at/responded_at, student_profiles.updated_at,
        //     body_measurements.measured_at/created_at
        // V10: workout_executions.started_at/completed_at, execution_exercises.completed_at
        // V11: body_measurements.revised_at/discarded_at, body_measurement_revisions.revised_at
        // V12: nutritionist_profiles.updated_at; nutrition_links.permissions_updated_at/linked_at/created_at/updated_at/ended_at;
        //      anamneses.draft_updated_at/first_completed_at/created_at/updated_at; anamnesis_revisions.submitted_at;
        //      anamnesis_erasures.erased_at
        // V13: exercises.updated_at; students.ended_at; workouts.updated_at; workout_executions.cancelled_at/updated_at;
        //      execution_exercises.skipped_at; execution_sets.recorded_at/updated_at; execution_corrections.corrected_at;
        //      training_audit_events.occurred_at
        assertThat(cols).hasSize(40);
        assertThat(cols).allSatisfy(c -> assertThat(c.get("data_type")).isEqualTo("timestamp with time zone"));
    }

    // ------------------------------------------------------------------ constraints

    @Test
    void users_emailUnicoSemDiferenciarMaiusculas() {
        String email = unique("dup");
        user(email, "PERSONAL");

        assertThatThrownBy(() -> user(email, "STUDENT")).isInstanceOf(DataIntegrityViolationException.class);
        // Gravar fora do padrão canônico é barrado: não dá para contornar a UNIQUE com maiúsculas.
        String upper = email.toUpperCase();
        assertThatThrownBy(() -> user(upper, "STUDENT")).isInstanceOf(DataIntegrityViolationException.class);
        String other = "x" + unique("papel");
        assertThatThrownBy(() -> user(other, "ADMIN")).isInstanceOf(DataIntegrityViolationException.class);
    }

    @Test
    void students_umPerfilPorUsuario() {
        long personal = user(unique("p"), "PERSONAL");
        long studentUser = user(unique("s"), "STUDENT");
        student(studentUser, personal);

        assertThatThrownBy(() -> student(studentUser, personal)).isInstanceOf(DataIntegrityViolationException.class);
    }

    @Test
    void workouts_alunoPrecisaSerDoMesmoPersonal() {
        long personalA = user(unique("a"), "PERSONAL");
        long personalB = user(unique("b"), "PERSONAL");
        long studentOfA = student(user(unique("s"), "STUDENT"), personalA);

        assertThatThrownBy(() -> workout(personalB, studentOfA)).isInstanceOf(DataIntegrityViolationException.class);
    }

    @Test
    void workoutExercises_seriesRepeticoesDescansoEPosicaoValidados() {
        long personal = user(unique("p"), "PERSONAL");
        long workout = workout(personal, student(user(unique("s"), "STUDENT"), personal));
        long exercise = exercise(personal);

        item(workout, exercise, 1, 3, 10, null); // descanso opcional
        item(workout, exercise, 2, 3, 10, 0);    // descanso zero é permitido

        assertThatThrownBy(() -> item(workout, exercise, 1, 3, 10, 30))
                .as("posição repetida no mesmo treino").isInstanceOf(DataIntegrityViolationException.class);
        assertThatThrownBy(() -> item(workout, exercise, 3, 0, 10, 30))
                .as("séries zero").isInstanceOf(DataIntegrityViolationException.class);
        assertThatThrownBy(() -> item(workout, exercise, 3, 3, -1, 30))
                .as("repetições negativas").isInstanceOf(DataIntegrityViolationException.class);
        assertThatThrownBy(() -> item(workout, exercise, 3, 3, 10, -5))
                .as("descanso negativo").isInstanceOf(DataIntegrityViolationException.class);
        assertThatThrownBy(() -> item(workout, exercise, 0, 3, 10, 30))
                .as("posição zero").isInstanceOf(DataIntegrityViolationException.class);
    }

    // ------------------------------------------------------------------ V6: dono do exercício = dono do treino

    @Test
    void workoutExercises_exercicioDeOutroPersonal_eRejeitadoPeloBanco() {
        long personalA = user(unique("a"), "PERSONAL");
        long personalB = user(unique("b"), "PERSONAL");
        long workoutOfA = workout(personalA, student(user(unique("s"), "STUDENT"), personalA));
        long exerciseOfA = exercise(personalA);
        long exerciseOfB = exercise(personalB);

        // associação válida continua funcionando
        itemRaw(workoutOfA, exerciseOfA, personalA, 1);

        // exercício de B no treino de A — com o dono do treino: FK do exercício recusa
        assertThatThrownBy(() -> itemRaw(workoutOfA, exerciseOfB, personalA, 2))
                .isInstanceOf(DataIntegrityViolationException.class)
                .hasMessageContaining("fk_workout_exercises_exercise");
        // ... com o dono do exercício: FK do treino recusa
        assertThatThrownBy(() -> itemRaw(workoutOfA, exerciseOfB, personalB, 2))
                .isInstanceOf(DataIntegrityViolationException.class)
                .hasMessageContaining("fk_workout_exercises_workout");
        // trocar o exercício de um item válido por um de outro dono também é recusado
        assertThatThrownBy(() -> jdbc.update(
                "UPDATE workout_exercises SET exercise_id = ? WHERE workout_id = ?", exerciseOfB, workoutOfA))
                .isInstanceOf(DataIntegrityViolationException.class);
        // e mudar o dono do item para "casar" com o exercício quebra a FK do treino
        assertThatThrownBy(() -> jdbc.update(
                "UPDATE workout_exercises SET personal_id = ?, exercise_id = ? WHERE workout_id = ?",
                personalB, exerciseOfB, workoutOfA))
                .isInstanceOf(DataIntegrityViolationException.class);

        assertThat(jdbc.queryForObject("SELECT exercise_id FROM workout_exercises WHERE workout_id = ?",
                Long.class, workoutOfA)).isEqualTo(exerciseOfA);
    }

    @Test
    void workouts_naoPodemTrocarDeDonoComItens() {
        long personalA = user(unique("a"), "PERSONAL");
        long personalB = user(unique("b"), "PERSONAL");
        long workout = workout(personalA, student(user(unique("s"), "STUDENT"), personalA));
        item(workout, exercise(personalA), 1, 3, 10, null);

        assertThatThrownBy(() -> jdbc.update("UPDATE workouts SET personal_id = ? WHERE id = ?", personalB, workout))
                .isInstanceOf(DataIntegrityViolationException.class);
    }

    // ------------------------------------------------------------------ V7: idempotência da conclusão

    @Test
    void workoutSessions_mesmaChaveNoMesmoTreinoERejeitada_chavesDiferentesSaoPermitidas() {
        long personal = user(unique("p"), "PERSONAL");
        long workout = workout(personal, student(user(unique("s"), "STUDENT"), personal));
        UUID key = UUID.randomUUID();

        session(workout, key);
        session(workout, UUID.randomUUID()); // outra conclusão legítima do mesmo treino

        assertThatThrownBy(() -> session(workout, key)).isInstanceOf(DataIntegrityViolationException.class);
        assertThatThrownBy(() -> jdbc.update("INSERT INTO workout_sessions (workout_id) VALUES (?)", workout))
                .as("chave é obrigatória").isInstanceOf(DataIntegrityViolationException.class);
        assertThat(count("workout_sessions WHERE workout_id = " + workout)).isEqualTo(2);
    }

    // ------------------------------------------------------------------ exclusão física x histórico

    @Test
    void treinoComConclusoes_naoPodeSerApagado_conclusoesNuncaSomemPorCascata() {
        long personal = user(unique("p"), "PERSONAL");
        long workout = workout(personal, student(user(unique("s"), "STUDENT"), personal));
        long exercise = exercise(personal);
        item(workout, exercise, 1, 3, 10, 60);
        session(workout, UUID.randomUUID());

        assertThatThrownBy(() -> jdbc.update("DELETE FROM workouts WHERE id = ?", workout))
                .isInstanceOf(DataIntegrityViolationException.class);
        assertThat(count("workout_sessions WHERE workout_id = " + workout)).isEqualTo(1);
    }

    @Test
    void treinoSemConclusoes_apagadoLevaOsItens_masExercicioUsadoNaoPodeSerApagado() {
        long personal = user(unique("p"), "PERSONAL");
        long workout = workout(personal, student(user(unique("s"), "STUDENT"), personal));
        long exercise = exercise(personal);
        item(workout, exercise, 1, 3, 10, 60);

        assertThatThrownBy(() -> jdbc.update("DELETE FROM exercises WHERE id = ?", exercise))
                .isInstanceOf(DataIntegrityViolationException.class);

        jdbc.update("DELETE FROM workouts WHERE id = ?", workout);
        assertThat(count("workout_exercises WHERE workout_id = " + workout)).isZero();
    }

    @Test
    void usuarioComAlunosOuTreinos_naoPodeSerApagado() {
        long personal = user(unique("p"), "PERSONAL");
        long studentUser = user(unique("s"), "STUDENT");
        student(studentUser, personal);

        assertThatThrownBy(() -> jdbc.update("DELETE FROM users WHERE id = ?", personal))
                .isInstanceOf(DataIntegrityViolationException.class);
        assertThatThrownBy(() -> jdbc.update("DELETE FROM users WHERE id = ?", studentUser))
                .isInstanceOf(DataIntegrityViolationException.class);
    }

    @Test
    void medidaCorrigida_auditoriaImpedeApagarSemQuerer_eEstadosDeRevisaoSaoConsistentes() {
        long studentUser = user(unique("m"), "STUDENT");
        long id = jdbc.queryForObject("INSERT INTO body_measurements (user_id, weight_kg, recorded_by, source, request_id) "
                + "VALUES (?, 70, ?, 'STUDENT', ?) RETURNING id", Long.class, studentUser, studentUser, UUID.randomUUID());
        jdbc.update("INSERT INTO body_measurement_revisions (measurement_id, action, previous_weight_kg, new_weight_kg, revised_by, source) "
                + "VALUES (?, 'CORRECTED', 71, 70, ?, 'STUDENT')", id, studentUser);

        // V11: sem CASCADE — apagar a medida exige apagar a auditoria explicitamente
        assertThatThrownBy(() -> jdbc.update("DELETE FROM body_measurements WHERE id = ?", id))
                .isInstanceOf(DataIntegrityViolationException.class);
        // revisão sem autor, descarte sem autor e contador incoerente são barrados pelo banco
        assertThatThrownBy(() -> jdbc.update("UPDATE body_measurements SET revised_at = now() WHERE id = ?", id))
                .isInstanceOf(DataIntegrityViolationException.class);
        assertThatThrownBy(() -> jdbc.update("UPDATE body_measurements SET discarded_at = now() WHERE id = ?", id))
                .isInstanceOf(DataIntegrityViolationException.class);
        assertThatThrownBy(() -> jdbc.update("INSERT INTO body_measurement_revisions (measurement_id, action, revised_by, source) "
                + "VALUES (?, 'MERGED', ?, 'STUDENT')", id, studentUser)).isInstanceOf(DataIntegrityViolationException.class);
        jdbc.update("UPDATE body_measurements SET revised_at = now(), revised_by = ?, revision_count = 1 WHERE id = ?", studentUser, id);
        // correção não pode deixar a observação sem valor
        assertThatThrownBy(() -> jdbc.update("UPDATE body_measurements SET weight_kg = NULL WHERE id = ?", id))
                .isInstanceOf(DataIntegrityViolationException.class);
    }

    // ------------------------------------------------------------------ helpers (SQL puro, sem JPA)

    private static String unique(String prefix) {
        return prefix + "-" + UUID.randomUUID() + "@test.dev";
    }

    private long user(String email, String role) {
        // V8: username obrigatório e único
        String username = "u" + java.util.UUID.randomUUID().toString().replace("-", "").substring(0, 12);
        return jdbc.queryForObject("INSERT INTO users (name, email, username, password_hash, role) VALUES ('T', ?, ?, 'x', ?) RETURNING id",
                Long.class, email, username, role);
    }

    private long student(long userId, long personalId) {
        return jdbc.queryForObject("INSERT INTO students (user_id, personal_id) VALUES (?, ?) RETURNING id",
                Long.class, userId, personalId);
    }

    private long workout(long personalId, long studentId) {
        return jdbc.queryForObject("INSERT INTO workouts (personal_id, student_id, name) VALUES (?, ?, 'W') RETURNING id",
                Long.class, personalId, studentId);
    }

    private long exercise(long personalId) {
        return jdbc.queryForObject("INSERT INTO exercises (personal_id, name) VALUES (?, 'E') RETURNING id",
                Long.class, personalId);
    }

    /** Item com personal_id copiado do treino, como a aplicação faz. */
    private void item(long workoutId, long exerciseId, int position, int sets, int reps, Integer rest) {
        jdbc.update("INSERT INTO workout_exercises (workout_id, exercise_id, personal_id, position, sets, repetitions, rest_seconds) "
                + "SELECT ?, ?, w.personal_id, ?, ?, ?, ? FROM workouts w WHERE w.id = ?",
                workoutId, exerciseId, position, sets, reps, rest, workoutId);
    }

    /** Item com personal_id arbitrário, para simular gravação direta errada no banco. */
    private void itemRaw(long workoutId, long exerciseId, long personalId, int position) {
        jdbc.update("INSERT INTO workout_exercises (workout_id, exercise_id, personal_id, position, sets, repetitions) "
                + "VALUES (?, ?, ?, ?, 3, 10)", workoutId, exerciseId, personalId, position);
    }

    private void session(long workoutId, UUID requestId) {
        jdbc.update("INSERT INTO workout_sessions (workout_id, request_id) VALUES (?, ?)", workoutId, requestId);
    }

    private long count(String fromWhere) {
        return jdbc.queryForObject("SELECT COUNT(*) FROM " + fromWhere, Long.class);
    }
}

package br.com.stepup.export;

import br.com.stepup.audit.AuditAction;
import br.com.stepup.audit.TrainingAudit;
import br.com.stepup.common.exception.FieldValidationException;
import br.com.stepup.user.User;
import br.com.stepup.user.UserRepository;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.sql.Array;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.*;

/**
 * Exportação dos dados pessoais do titular (v0.1.2) — formato "stepup-export", versão 1 (documentado em
 * documentacao-steps/v1.2.0/v0.1.2_independent_training.md §8).
 *
 * Inclui: conta (sem credenciais), ficha, medidas + correções, anamnese (rascunho e revisões), exercícios
 * próprios, treinos de que é titular (próprios e prescritos), conclusões, execuções com séries, correções,
 * vínculos (só nome/@ de cada profissional e as permissões concedidas) e a trilha de auditoria de treino.
 *
 * Nunca inclui: hash de senha, tokens, segredos, chaves de idempotência, anotações privadas do profissional
 * sobre o aluno, nem dados de outros alunos ou bibliotecas privadas de terceiros.
 * Não é um backup restaurável: não existe importação.
 */
@Service
public class ExportService {

    public static final String FORMAT = "stepup-export";
    public static final int VERSION = 1;

    private final JdbcTemplate jdbc;
    private final UserRepository users;
    private final PasswordEncoder passwordEncoder;
    private final ObjectMapper mapper;
    private final TrainingAudit audit;

    public ExportService(JdbcTemplate jdbc, UserRepository users, PasswordEncoder passwordEncoder, ObjectMapper mapper,
                         TrainingAudit audit) {
        this.jdbc = jdbc;
        this.users = users;
        this.passwordEncoder = passwordEncoder;
        this.mapper = mapper;
        this.audit = audit;
    }

    /** Confirma a identidade do titular (senha atual) antes de gerar. Senha errada = 400 (não 401: não derruba a sessão). */
    @Transactional
    public Map<String, Object> export(Long userId, String password) {
        User user = users.findById(userId).filter(User::isActive)
                .orElseThrow(() -> new FieldValidationException(Map.of("password", "Senha incorreta")));
        if (password == null || password.isEmpty() || !passwordEncoder.matches(password, user.getPasswordHash())) {
            throw new FieldValidationException(Map.of("password", "Senha incorreta"));
        }

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("format", FORMAT);
        out.put("version", VERSION);
        out.put("generatedAt", Instant.now().toString());
        out.put("notice", "Arquivo com dados pessoais e de saúde. Guarde em local seguro e não compartilhe. "
                + "Esta exportação serve para consulta e portabilidade; não é um backup restaurável no StepUp.");
        out.put("account", one("""
                SELECT name, email, username, role, created_at FROM users WHERE id = ?""", userId));
        out.put("profile", one("SELECT birth_date, goal, updated_at FROM student_profiles WHERE user_id = ?", userId));
        out.put("measurements", measurements(userId));
        out.put("anamnesis", anamnesis(userId));
        out.put("customExercises", rows("""
                SELECT id, name, muscle_group, equipment, description, active, created_at, updated_at
                FROM exercises WHERE owner_user_id = ? ORDER BY id""", userId));
        out.put("workouts", workouts(userId));
        out.put("completions", rows("""
                SELECT s.id, s.workout_id, s.completed_at,
                       EXISTS (SELECT 1 FROM workout_executions e WHERE e.session_id = s.id) AS detailed
                FROM workout_sessions s JOIN workouts w ON w.id = s.workout_id
                WHERE w.owner_user_id = ? ORDER BY s.completed_at, s.id""", userId));
        out.put("executions", executions(userId));
        out.put("trainingLinks", rows("""
                SELECT s.id, u.name AS professional_name, u.username AS professional_username, s.origin, s.active,
                       s.created_at, s.ended_at, (s.ended_by = s.user_id) AS ended_by_me,
                       s.can_view_measurements, s.can_edit_measurements, s.can_view_anamnesis_activity,
                       s.can_view_anamnesis_health, s.can_view_anamnesis_nutrition, s.can_view_anamnesis_history,
                       s.can_view_independent_workouts, s.can_view_training_history, s.can_view_training_metrics,
                       s.permissions_updated_at
                FROM students s JOIN users u ON u.id = s.personal_id
                WHERE s.user_id = ? ORDER BY s.id""", userId));
        out.put("nutritionLinks", rows("""
                SELECT n.id, u.name AS professional_name, u.username AS professional_username, n.active,
                       n.created_at, n.linked_at, n.ended_at, (n.ended_by = n.student_user_id) AS ended_by_me,
                       n.can_view_measurements, n.can_view_anamnesis_activity, n.can_view_anamnesis_health,
                       n.can_view_anamnesis_nutrition, n.permissions_updated_at
                FROM nutrition_links n JOIN users u ON u.id = n.nutritionist_id
                WHERE n.student_user_id = ? ORDER BY n.id""", userId));
        out.put("trainingAudit", rows("""
                SELECT a.action, a.occurred_at, a.workout_id, a.execution_id, a.link_id,
                       (a.actor_user_id = a.subject_user_id) AS by_me,
                       CASE WHEN a.actor_user_id = a.subject_user_id THEN NULL ELSE u.name END AS actor_name,
                       a.details
                FROM training_audit_events a JOIN users u ON u.id = a.actor_user_id
                WHERE a.subject_user_id = ? ORDER BY a.occurred_at, a.id""", userId));

        audit.record(userId, userId, AuditAction.DATA_EXPORTED, TrainingAudit.Ref.none(), Map.of("format", FORMAT, "version", VERSION));
        return out;
    }

    private Map<String, Object> measurements(Long userId) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("entries", rows("""
                SELECT b.id, b.measured_at, b.weight_kg, b.height_cm, b.source, (b.recorded_by = b.user_id) AS recorded_by_me,
                       b.created_at, b.revised_at, b.revision_count, b.discarded_at
                FROM body_measurements b WHERE b.user_id = ? ORDER BY b.measured_at, b.id""", userId));
        m.put("revisions", rows("""
                SELECT r.measurement_id, r.action, r.previous_weight_kg, r.previous_height_cm, r.new_weight_kg,
                       r.new_height_cm, r.source, (r.revised_by = b.user_id) AS revised_by_me, r.revised_at
                FROM body_measurement_revisions r JOIN body_measurements b ON b.id = r.measurement_id
                WHERE b.user_id = ? ORDER BY r.revised_at, r.id""", userId));
        return m;
    }

    private Map<String, Object> anamnesis(Long userId) {
        Map<String, Object> a = new LinkedHashMap<>();
        a.put("current", one("""
                SELECT status, schema_version, draft, draft_step, draft_updated_at, revision_count, first_completed_at,
                       created_at, updated_at
                FROM anamneses WHERE user_id = ?""", userId));
        a.put("revisions", rows("""
                SELECT r.revision_number, r.schema_version, r.answers, r.submitted_at, (r.submitted_by = an.user_id) AS submitted_by_me
                FROM anamnesis_revisions r JOIN anamneses an ON an.id = r.anamnesis_id
                WHERE an.user_id = ? ORDER BY r.revision_number""", userId));
        a.put("erasures", rows("SELECT erased_at, revisions_erased FROM anamnesis_erasures WHERE user_id = ? ORDER BY erased_at", userId));
        return a;
    }

    private List<Map<String, Object>> workouts(Long userId) {
        List<Map<String, Object>> list = rows("""
                SELECT w.id, w.name, w.description, w.origin, u.name AS author_name, (w.author_user_id = w.owner_user_id) AS authored_by_me,
                       w.active, w.copied_from_workout_id, w.created_at, w.updated_at
                FROM workouts w JOIN users u ON u.id = w.author_user_id
                WHERE w.owner_user_id = ? ORDER BY w.created_at, w.id""", userId);
        Map<Long, List<Map<String, Object>>> items = group(rows("""
                SELECT we.workout_id, we.position, e.name AS exercise_name, e.muscle_group, e.equipment, we.sets, we.repetitions,
                       we.rest_seconds, we.load_value, we.load_unit, we.notes
                FROM workout_exercises we JOIN workouts w ON w.id = we.workout_id JOIN exercises e ON e.id = we.exercise_id
                WHERE w.owner_user_id = ? ORDER BY we.workout_id, we.position""", userId), "workoutId");
        for (Map<String, Object> w : list) w.put("exercises", items.getOrDefault(w.get("id"), List.of()));
        return list;
    }

    private List<Map<String, Object>> executions(Long userId) {
        List<Map<String, Object>> list = rows("""
                SELECT e.id, e.workout_id, e.session_id, e.status, e.workout_name, e.workout_origin, e.workout_description,
                       e.snapshot_backfilled, e.started_at, e.completed_at, e.cancelled_at
                FROM workout_executions e WHERE e.owner_user_id = ? ORDER BY e.started_at, e.id""", userId);
        Map<Long, List<Map<String, Object>>> exercises = group(rows("""
                SELECT x.id, x.execution_id, x.position, x.exercise_name, x.muscle_group, x.equipment, x.prescribed_sets,
                       x.prescribed_reps, x.prescribed_rest, x.prescribed_load_value, x.prescribed_load_unit, x.prescribed_notes,
                       x.note, x.completed_at, x.skipped_at
                FROM execution_exercises x JOIN workout_executions e ON e.id = x.execution_id
                WHERE e.owner_user_id = ? ORDER BY x.execution_id, x.position""", userId), "executionId");
        Map<Long, List<Map<String, Object>>> sets = group(rows("""
                SELECT s.execution_exercise_id, s.set_number, s.planned_reps, s.performed_reps, s.load_type, s.load_value,
                       s.load_unit, s.rpe, s.rir, s.recorded_at, s.updated_at
                FROM execution_sets s JOIN execution_exercises x ON x.id = s.execution_exercise_id
                JOIN workout_executions e ON e.id = x.execution_id
                WHERE e.owner_user_id = ? ORDER BY s.execution_exercise_id, s.set_number""", userId), "executionExerciseId");
        Map<Long, List<Map<String, Object>>> corrections = group(rows("""
                SELECT c.execution_id, x.position, c.set_number, c.previous_value, c.new_value, c.reason,
                       (c.corrected_by = e.owner_user_id) AS corrected_by_me, c.corrected_at
                FROM execution_corrections c JOIN workout_executions e ON e.id = c.execution_id
                JOIN execution_exercises x ON x.id = c.execution_exercise_id
                WHERE e.owner_user_id = ? ORDER BY c.corrected_at, c.id""", userId), "executionId");
        for (Map<String, Object> e : list) {
            List<Map<String, Object>> xs = exercises.getOrDefault(e.get("id"), List.of());
            for (Map<String, Object> x : xs) {
                x.put("sets", sets.getOrDefault(x.get("id"), List.of()));
                x.remove("id");
            }
            e.put("exercises", xs);
            e.put("corrections", corrections.getOrDefault(e.get("id"), List.of()));
        }
        return list;
    }

    // ------------------------------------------------------------------ utilitários

    private Map<String, Object> one(String sql, Object... args) {
        List<Map<String, Object>> list = rows(sql, args);
        return list.isEmpty() ? null : list.get(0);
    }

    private List<Map<String, Object>> rows(String sql, Object... args) {
        List<Map<String, Object>> out = new ArrayList<>();
        for (Map<String, Object> row : jdbc.queryForList(sql, args)) {
            Map<String, Object> m = new LinkedHashMap<>();
            row.forEach((k, v) -> m.put(camel(k), value(v)));
            out.add(m);
        }
        return out;
    }

    /** Agrupa por uma chave numérica e remove a chave de cada item (já implícita no pai). */
    private static Map<Long, List<Map<String, Object>>> group(List<Map<String, Object>> rows, String key) {
        Map<Long, List<Map<String, Object>>> out = new HashMap<>();
        for (Map<String, Object> r : rows) {
            Long id = ((Number) r.remove(key)).longValue();
            out.computeIfAbsent(id, k -> new ArrayList<>()).add(r);
        }
        return out;
    }

    private Object value(Object v) {
        try {
            if (v instanceof Timestamp t) return t.toInstant().toString();
            if (v instanceof java.sql.Date d) return d.toLocalDate().toString();
            if (v instanceof Array a) return a.getArray();
            // JSONB chega como org.postgresql.util.PGobject (driver só em runtime): toString() = valor JSON
            if (v != null && "org.postgresql.util.PGobject".equals(v.getClass().getName())) {
                String json = v.toString();
                return json == null ? null : (JsonNode) mapper.readTree(json);
            }
            return v;
        } catch (SQLException | com.fasterxml.jackson.core.JsonProcessingException e) {
            throw new IllegalStateException("Falha ao montar a exportação", e);
        }
    }

    static String camel(String snake) {
        StringBuilder sb = new StringBuilder();
        boolean up = false;
        for (char c : snake.toCharArray()) {
            if (c == '_') {
                up = true;
            } else {
                sb.append(up ? Character.toUpperCase(c) : c);
                up = false;
            }
        }
        return sb.toString();
    }
}

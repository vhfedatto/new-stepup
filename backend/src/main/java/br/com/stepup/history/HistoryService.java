package br.com.stepup.history;

import br.com.stepup.common.exception.NotFoundException;
import br.com.stepup.execution.ExecutionCorrection;
import br.com.stepup.execution.ExecutionCorrectionRepository;
import br.com.stepup.execution.ExecutionExercise;
import br.com.stepup.execution.ExecutionStatus;
import br.com.stepup.execution.WorkoutExecution;
import br.com.stepup.execution.WorkoutExecutionRepository;
import br.com.stepup.execution.dto.ExecutionResponse;
import br.com.stepup.history.HistoryDtos.*;
import br.com.stepup.progress.TrainingMath;
import br.com.stepup.student.Student;
import br.com.stepup.student.StudentRepository;
import br.com.stepup.user.User;
import br.com.stepup.user.UserRepository;
import br.com.stepup.workout.WorkoutOrigin;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.sql.Timestamp;
import java.time.DateTimeException;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.*;
import java.util.function.Function;
import java.util.stream.Collectors;

/**
 * v0.1.2 — histórico completo de conclusões, paginado, com filtros (período, exercício, treino e origem).
 * Lê os SNAPSHOTS das execuções (nome do treino, exercícios, prescrição e séries da época), nunca a configuração
 * atual do treino. Conclusões antigas sem execução aparecem como "sem detalhe".
 *
 * Escopo (sempre no backend):
 *  - aluno: tudo de que é titular;
 *  - personal sem permissão de histórico: só conclusões dos treinos que ELE prescreveu para o vínculo;
 *  - personal com permissão: tudo do titular, mas treinos de outros profissionais aparecem sem identificar o autor.
 */
@Service
@Transactional(readOnly = true)
public class HistoryService {

    private static final int MAX_SIZE = 50;

    private final NamedParameterJdbcTemplate jdbc;
    private final WorkoutExecutionRepository executions;
    private final ExecutionCorrectionRepository corrections;
    private final StudentRepository links;
    private final UserRepository users;
    private final ObjectMapper mapper;

    public HistoryService(NamedParameterJdbcTemplate jdbc, WorkoutExecutionRepository executions,
                          ExecutionCorrectionRepository corrections, StudentRepository links, UserRepository users,
                          ObjectMapper mapper) {
        this.jdbc = jdbc;
        this.executions = executions;
        this.corrections = corrections;
        this.links = links;
        this.users = users;
        this.mapper = mapper;
    }

    /** Quem pergunta e o que pode ver. onlyPersonalId != null = restrito aos treinos prescritos por esse personal. */
    public record Scope(Long ownerUserId, Long onlyPersonalId, Long viewerPersonalId) {
        String label() {
            if (viewerPersonalId == null) return "OWNER";
            return onlyPersonalId == null ? "ALL_SHARED" : "OWN_PRESCRIPTIONS";
        }
    }

    public record Filter(LocalDate from, LocalDate to, Long exerciseId, Long workoutId, String origin, Integer page,
                         Integer size, String tz) {
    }

    public static Scope forStudent(Long userId) {
        return new Scope(userId, null, null);
    }

    public Scope forPersonal(Long personalId, Long linkId) {
        Student link = links.findByIdAndPersonalIdAndActiveTrue(linkId, personalId)
                .filter(l -> l.getUser().isActive())
                .orElseThrow(() -> new NotFoundException("Aluno", linkId));
        return new Scope(link.getUser().getId(), link.trainingScopes().history() ? null : personalId, personalId);
    }

    public HistoryPage page(Scope scope, Filter f) {
        int size = f.size() == null ? 20 : Math.max(1, Math.min(MAX_SIZE, f.size()));
        int page = f.page() == null ? 0 : Math.max(0, f.page());
        ZoneId zone = zone(f.tz());

        StringBuilder where = new StringBuilder(" WHERE w.owner_user_id = :owner");
        MapSqlParameterSource p = new MapSqlParameterSource("owner", scope.ownerUserId());
        if (scope.onlyPersonalId() != null) {
            where.append(" AND w.personal_id = :personal");
            p.addValue("personal", scope.onlyPersonalId());
        }
        if (f.from() != null) {
            where.append(" AND s.completed_at >= :from");
            p.addValue("from", Timestamp.from(f.from().atStartOfDay(zone).toInstant()));
        }
        if (f.to() != null) {
            where.append(" AND s.completed_at < :to");
            p.addValue("to", Timestamp.from(f.to().plusDays(1).atStartOfDay(zone).toInstant()));
        }
        if (f.workoutId() != null) {
            where.append(" AND s.workout_id = :workoutId");
            p.addValue("workoutId", f.workoutId());
        }
        if (f.origin() != null && !f.origin().isBlank()) {
            WorkoutOrigin origin;
            try {
                origin = WorkoutOrigin.valueOf(f.origin().trim().toUpperCase());
            } catch (IllegalArgumentException e) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Origem deve ser PRESCRIBED ou INDEPENDENT");
            }
            where.append(" AND COALESCE(e.workout_origin, w.origin) = :origin");
            p.addValue("origin", origin.name());
        }
        if (f.exerciseId() != null) {
            where.append(" AND EXISTS (SELECT 1 FROM execution_exercises x WHERE x.execution_id = e.id"
                    + " AND x.exercise_id = :exerciseId AND x.completed_at IS NOT NULL)");
            p.addValue("exerciseId", f.exerciseId());
        }
        String from = " FROM workout_sessions s JOIN workouts w ON w.id = s.workout_id"
                + " LEFT JOIN workout_executions e ON e.session_id = s.id";

        Long total = jdbc.queryForObject("SELECT COUNT(*)" + from + where, p, Long.class);
        p.addValue("limit", size).addValue("offset", (long) page * size);
        List<Row> rows = jdbc.query("SELECT s.id AS session_id, s.workout_id, s.completed_at, e.id AS execution_id,"
                + " COALESCE(e.workout_name, w.name) AS workout_name, COALESCE(e.workout_origin, w.origin) AS origin,"
                + " COALESCE(e.workout_author_user_id, w.author_user_id) AS author_id"
                + from + where + " ORDER BY s.completed_at DESC, s.id DESC LIMIT :limit OFFSET :offset", p,
                (rs, i) -> new Row(rs.getLong("session_id"), rs.getLong("workout_id"), rs.getTimestamp("completed_at").toInstant(),
                        (Long) rs.getObject("execution_id"), rs.getString("workout_name"), WorkoutOrigin.valueOf(rs.getString("origin")),
                        rs.getLong("author_id")));

        List<Long> executionIds = rows.stream().map(Row::executionId).filter(Objects::nonNull).toList();
        Map<Long, WorkoutExecution> detail = executionIds.isEmpty() ? Map.of()
                : executions.findAllById(executionIds).stream().collect(Collectors.toMap(WorkoutExecution::getId, Function.identity()));
        Map<Long, String> names = namesOf(rows.stream().map(Row::authorId).collect(Collectors.toSet()));

        List<HistoryItem> items = rows.stream().map(r -> {
            Author author = author(scope, r.origin(), r.authorId(), names);
            WorkoutExecution e = r.executionId() == null ? null : detail.get(r.executionId());
            if (e == null) {
                return new HistoryItem(r.sessionId(), null, r.workoutId(), r.workoutName(), r.origin(), author.name(),
                        author.other(), r.completedAt(), false, null, null, null, null, null, null);
            }
            TrainingMath.Totals t = TrainingMath.totals(e);
            return new HistoryItem(r.sessionId(), e.getId(), r.workoutId(), r.workoutName(), r.origin(), author.name(),
                    author.other(), r.completedAt(), true, t.exercisesDone(), t.exercisesSkipped(), e.getExercises().size(),
                    t.sets(), t.reps(), t.volumeKg());
        }).toList();
        long totalItems = total == null ? 0 : total;
        return new HistoryPage(items, page, size, totalItems, (int) ((totalItems + size - 1) / size), scope.label(), filters(scope));
    }

    /** Execução CONCLUÍDA dentro do escopo; fora dele = 404 (não revela existência). */
    public ExecutionDetail detail(Scope scope, Long executionId) {
        WorkoutExecution e = executions.findById(executionId)
                .filter(x -> x.getOwnerUserId().equals(scope.ownerUserId()))
                .filter(x -> x.getStatus() == ExecutionStatus.COMPLETED)
                .filter(x -> scope.onlyPersonalId() == null || scope.onlyPersonalId().equals(x.getWorkout().getPersonalId()))
                .orElseThrow(() -> new NotFoundException("Execução", executionId));
        List<ExecutionCorrection> list = corrections.findAllByExecutionIdOrderByCorrectedAtAscIdAsc(e.getId());
        Set<Long> ids = new HashSet<>();
        ids.add(e.getWorkoutAuthorUserId());
        list.forEach(c -> ids.add(c.getCorrectedBy()));
        Map<Long, String> names = namesOf(ids);
        Map<Long, ExecutionExercise> byId = e.getExercises().stream().collect(Collectors.toMap(ExecutionExercise::getId, Function.identity()));
        List<CorrectionView> views = list.stream().map(c -> {
            ExecutionExercise x = byId.get(c.getExecutionExerciseId());
            return new CorrectionView(c.getId(), x == null ? 0 : x.getPosition(), x == null ? null : x.getExerciseName(),
                    c.getSetNumber(), read(c.getPreviousValue()), read(c.getNewValue()), c.getReason(),
                    names.get(c.getCorrectedBy()), c.getCorrectedAt());
        }).toList();
        Author author = author(scope, e.getWorkoutOrigin(), e.getWorkoutAuthorUserId(), names);
        return new ExecutionDetail(ExecutionResponse.from(e), author.name(), author.other(), TrainingMath.totals(e), views);
    }

    private Filters filters(Scope scope) {
        MapSqlParameterSource p = new MapSqlParameterSource("owner", scope.ownerUserId());
        String personal = "";
        if (scope.onlyPersonalId() != null) {
            personal = " AND w.personal_id = :personal";
            p.addValue("personal", scope.onlyPersonalId());
        }
        List<Option> exercises = jdbc.query("SELECT DISTINCT ON (x.exercise_id) x.exercise_id, x.exercise_name"
                + " FROM execution_exercises x JOIN workout_executions e ON e.id = x.execution_id JOIN workouts w ON w.id = e.workout_id"
                + " WHERE e.status = 'COMPLETED' AND x.completed_at IS NOT NULL AND w.owner_user_id = :owner" + personal
                + " ORDER BY x.exercise_id, e.completed_at DESC", p, (rs, i) -> new Option(rs.getLong(1), rs.getString(2)));
        List<Option> workouts = jdbc.query("SELECT DISTINCT ON (w.id) w.id, COALESCE(e.workout_name, w.name)"
                + " FROM workout_sessions s JOIN workouts w ON w.id = s.workout_id LEFT JOIN workout_executions e ON e.session_id = s.id"
                + " WHERE w.owner_user_id = :owner" + personal
                + " ORDER BY w.id, s.completed_at DESC", p, (rs, i) -> new Option(rs.getLong(1), rs.getString(2)));
        Comparator<Option> byName = Comparator.comparing(o -> o.name().toLowerCase(Locale.ROOT));
        return new Filters(exercises.stream().sorted(byName).toList(), workouts.stream().sorted(byName).toList());
    }

    private record Row(Long sessionId, Long workoutId, Instant completedAt, Long executionId, String workoutName,
                       WorkoutOrigin origin, Long authorId) {
    }

    private record Author(String name, boolean other) {
    }

    private static Author author(Scope scope, WorkoutOrigin origin, Long authorId, Map<Long, String> names) {
        if (origin == WorkoutOrigin.INDEPENDENT) return new Author(null, false);
        if (scope.viewerPersonalId() == null || scope.viewerPersonalId().equals(authorId)) return new Author(names.get(authorId), false);
        return new Author(null, true);
    }

    private Map<Long, String> namesOf(Set<Long> ids) {
        if (ids.isEmpty()) return Map.of();
        return users.findAllById(ids).stream().collect(Collectors.toMap(User::getId, User::getName));
    }

    private Map<String, Object> read(String json) {
        try {
            return mapper.readValue(json, new TypeReference<>() { });
        } catch (Exception e) {
            throw new IllegalStateException("Correção gravada em formato inválido");
        }
    }

    static ZoneId zone(String tz) {
        if (tz == null || tz.isBlank()) return ZoneId.of("America/Sao_Paulo");
        try {
            return ZoneId.of(tz);
        } catch (DateTimeException e) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Fuso horário inválido");
        }
    }
}

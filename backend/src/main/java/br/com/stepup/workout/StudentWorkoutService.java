package br.com.stepup.workout;

import br.com.stepup.user.UserRepository;
import br.com.stepup.audit.AuditAction;
import br.com.stepup.audit.TrainingAudit;
import br.com.stepup.audit.TrainingAudit.Ref;
import br.com.stepup.common.exception.ConflictException;
import br.com.stepup.common.exception.NotFoundException;
import br.com.stepup.execution.WorkoutExecutionRepository;
import br.com.stepup.exercise.Exercise;
import br.com.stepup.exercise.ExerciseRepository;
import br.com.stepup.student.Student;
import br.com.stepup.student.StudentRepository;
import br.com.stepup.workout.dto.WorkoutExerciseRequest;
import br.com.stepup.workout.dto.WorkoutResponse;
import br.com.stepup.workout.dto.WorkoutSessionResponse;
import br.com.stepup.workout.dto.WorkoutSummaryResponse;
import br.com.stepup.workout.dto.WorkoutUpdateRequest;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;

/**
 * Lado do ALUNO. O aluno é sempre resolvido a partir do usuário autenticado (users.id do token);
 * nenhum id de dono vem do cliente. Treino de outro titular = 404.
 *
 * v0.1.2 — o aluno é o TITULAR (workouts.owner_user_id) de todos os seus treinos:
 *  - INDEPENDENT (próprios): cria, edita, duplica, arquiva, restaura e exclui (sem histórico);
 *  - PRESCRIBED: executa enquanto o vínculo estiver ativo; só leitura depois que o vínculo termina; nunca edita
 *    (403), mas pode duplicar como treino próprio.
 */
@Service
@Transactional
public class StudentWorkoutService {

    private final WorkoutRepository workouts;
    private final WorkoutSessionRepository sessions;
    private final StudentRepository students;
    private final WorkoutSummaries summaries;
    private final ExerciseRepository exercises;
    private final WorkoutExecutionRepository executions;
    private final TrainingAudit audit;
    private final UserRepository users;

    public StudentWorkoutService(WorkoutRepository workouts, WorkoutSessionRepository sessions, StudentRepository students,
                                 WorkoutSummaries summaries, ExerciseRepository exercises,
                                 WorkoutExecutionRepository executions, TrainingAudit audit, UserRepository users) {
        this.users = users;
        this.workouts = workouts;
        this.sessions = sessions;
        this.students = students;
        this.summaries = summaries;
        this.exercises = exercises;
        this.executions = executions;
        this.audit = audit;
    }

    // ---------------------------------------------------------------- leitura

    @Transactional(readOnly = true)
    public List<WorkoutSummaryResponse> list(Long userId) {
        return list(userId, "active");
    }

    /** active (padrão): próprios + prescritos de vínculos ativos; archived: próprios arquivados; former: de vínculos encerrados. */
    @Transactional(readOnly = true)
    public List<WorkoutSummaryResponse> list(Long userId, String status) {
        return summaries.of(switch (status) {
            case "active" -> workouts.findActiveForOwner(userId);
            case "archived" -> workouts.findAllByOwnerUserIdAndOriginAndActiveFalseOrderByCreatedAtDesc(userId, WorkoutOrigin.INDEPENDENT);
            case "former" -> workouts.findFormerPrescribedForOwner(userId);
            default -> throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "status deve ser active, archived ou former");
        });
    }

    @Transactional(readOnly = true)
    public WorkoutResponse findById(Long userId, Long workoutId) {
        Workout workout = visible(userId, workoutId);
        return WorkoutResponse.from(workout, access(workout));
    }

    /**
     * Treinos que o titular enxerga: próprios (ativos ou arquivados) e prescritos ainda ativos (de vínculo ativo ou
     * encerrado). Prescrito arquivado pelo personal some, como antes; o que foi feito continua no histórico.
     */
    public Workout visible(Long userId, Long workoutId) {
        return workouts.findByIdAndOwnerUserId(workoutId, userId)
                .filter(w -> w.isIndependent() || w.isActive())
                .orElseThrow(() -> new NotFoundException("Treino", workoutId));
    }

    public static WorkoutResponse.Access access(Workout w) {
        boolean linkActive = w.isIndependent() || w.getStudent().isActive();
        return new WorkoutResponse.Access(w.isIndependent(), w.isActive() && linkActive, linkActive);
    }

    // ---------------------------------------------------------------- execução / conclusão

    /**
     * Conclusão direta (contrato original, sem detalhe por exercício), idempotente pela {@code requestId}.
     * Trava o treino antes de gravar, serializando com a edição estrutural.
     */
    public Completion complete(Long userId, Long workoutId, UUID requestId) {
        Workout workout = lockedExecutable(userId, workoutId);
        boolean created = sessions.insertIfAbsent(workout.getId(), requestId) == 1;
        WorkoutSession session = sessions.findByWorkoutIdAndRequestId(workout.getId(), requestId)
                .orElseThrow(() -> new IllegalStateException("Conclusão não encontrada após o INSERT"));
        return new Completion(WorkoutSessionResponse.from(session), created);
    }

    /** created = false quando a chave já tinha sido usada (resposta é a conclusão original). */
    public record Completion(WorkoutSessionResponse session, boolean created) {
    }

    /**
     * Treino que o aluno pode executar agora, travado para esta transação: ativo, do titular e, se prescrito,
     * de vínculo ativo. Qualquer outro caso = 404 (não revela treinos alheios).
     */
    public Workout lockedExecutable(Long userId, Long workoutId) {
        Workout workout = workouts.lockOfOwner(workoutId, userId).filter(Workout::isActive)
                .orElseThrow(() -> new NotFoundException("Treino", workoutId));
        if (!workout.isIndependent() && !workout.getStudent().isActive()) throw new NotFoundException("Treino", workoutId);
        return workout;
    }

    /** Nome antigo (v0.1.8), mantido para quem já chamava. */
    public Workout lockedForStudent(Long userId, Long workoutId) {
        return lockedExecutable(userId, workoutId);
    }

    public List<Long> linkIds(Long userId) {
        return students.findAllByUserIdAndActiveTrue(userId).stream().map(Student::getId).toList();
    }

    // ---------------------------------------------------------------- treinos próprios (v0.1.2)

    public WorkoutResponse create(Long userId, WorkoutUpdateRequest req) {
        List<LoadUnit> units = WorkoutItems.units(req.exercises());
        Map<Long, Exercise> usable = usableExercises(userId, req.exercises(), Set.of());
        Workout workout = Workout.independent(userId, req.name().trim(), WorkoutItems.blankToNull(req.description()), null);
        workout.showAuthor(users.getReferenceById(userId));
        addItems(workout, req.exercises(), units, usable);
        Workout saved = workouts.saveAndFlush(workout);
        audit.record(userId, userId, AuditAction.WORKOUT_CREATED, Ref.workout(saved.getId()),
                Map.of("name", saved.getName(), "exercises", saved.getExercises().size()));
        return WorkoutResponse.from(saved, access(saved));
    }

    /**
     * Edição de treino próprio. Toda execução tem snapshot (V10/V13), então a estrutura pode mudar mesmo depois de
     * concluído: o histórico continua mostrando o que foi feito. Exceção: conclusões antigas feitas SEM execução
     * (contrato original) não têm snapshot; nesse caso só o nome e a descrição mudam (crie uma cópia).
     */
    public WorkoutResponse update(Long userId, Long workoutId, WorkoutUpdateRequest req) {
        Workout workout = ownedIndependent(userId, workoutId);
        List<LoadUnit> units = WorkoutItems.units(req.exercises());
        String previousName = workout.getName();
        workout.rename(req.name().trim());
        workout.describe(WorkoutItems.blankToNull(req.description()));
        boolean structureChanged = !WorkoutItems.sameStructure(workout, req.exercises(), units);
        if (structureChanged) {
            if (sessions.countWithoutSnapshot(workout.getId()) > 0) {
                throw new ConflictException("Este treino tem conclusões antigas sem registro por exercício; só o nome e a "
                        + "descrição podem mudar. Duplique o treino para alterar os exercícios.");
            }
            Set<Long> already = new HashSet<>();
            workout.getExercises().forEach(item -> already.add(item.getExercise().getId()));
            Map<Long, Exercise> usable = usableExercises(userId, req.exercises(), already);
            workout.clearExercises();
            workouts.flush();
            addItems(workout, req.exercises(), units, usable);
        }
        Workout saved = workouts.saveAndFlush(workout);
        Map<String, Object> details = new LinkedHashMap<>();
        details.put("name", saved.getName());
        if (!previousName.equals(saved.getName())) details.put("previousName", previousName);
        details.put("structureChanged", structureChanged);
        audit.record(userId, userId, AuditAction.WORKOUT_UPDATED, Ref.workout(saved.getId()), details);
        return WorkoutResponse.from(saved, access(saved));
    }

    /**
     * Duplica qualquer treino que o aluno enxerga (próprio, prescrito ativo ou de vínculo encerrado) como treino
     * PRÓPRIO. O original não muda. Exercícios da biblioteca privada de um personal não são referenciados pela cópia:
     * viram o exercício equivalente do catálogo (mesmo nome), um exercício próprio já existente com o mesmo nome ou
     * um exercício próprio novo com nome e grupo muscular (sem a descrição do profissional).
     */
    public WorkoutResponse duplicate(Long userId, Long workoutId, String requestedName) {
        Workout source = visible(userId, workoutId);
        String name = requestedName != null && !requestedName.isBlank() ? requestedName.trim() : copyName(source.getName());
        Workout copy = Workout.independent(userId, name, source.getDescription(), source.getId());
        copy.showAuthor(users.getReferenceById(userId));
        ExerciseMapper mapper = new ExerciseMapper(userId);
        for (WorkoutExercise item : source.getExercises()) {
            copy.addExercise(mapper.map(item.getExercise()), item.getSets(), item.getRepetitions(), item.getRestSeconds(),
                    item.getLoadValue(), item.getLoadUnit(), item.getNotes());
        }
        Workout saved = workouts.saveAndFlush(copy);
        audit.record(userId, userId, AuditAction.WORKOUT_DUPLICATED, Ref.workout(saved.getId()),
                Map.of("name", saved.getName(), "sourceWorkoutId", source.getId(), "sourceOrigin", source.getOrigin().name(),
                        "exercisesCreated", mapper.created));
        return WorkoutResponse.from(saved, access(saved));
    }

    public void archive(Long userId, Long workoutId) {
        Workout workout = ownedIndependent(userId, workoutId);
        if (!workout.isActive()) return;
        workout.deactivate();
        audit.record(userId, userId, AuditAction.WORKOUT_ARCHIVED, Ref.workout(workout.getId()), Map.of("name", workout.getName()));
    }

    public WorkoutResponse restore(Long userId, Long workoutId) {
        Workout workout = ownedIndependent(userId, workoutId);
        if (!workout.isActive()) {
            workout.restore();
            audit.record(userId, userId, AuditAction.WORKOUT_RESTORED, Ref.workout(workout.getId()), Map.of("name", workout.getName()));
        }
        return WorkoutResponse.from(workouts.saveAndFlush(workout), access(workout));
    }

    /** Exclusão física só sem nenhum histórico (conclusão ou execução, inclusive em andamento ou cancelada). */
    public void deletePermanently(Long userId, Long workoutId) {
        Workout workout = ownedIndependent(userId, workoutId);
        long completions = sessions.countByWorkoutId(workout.getId());
        if (completions > 0 || executions.countByWorkoutId(workout.getId()) > 0) {
            throw new ConflictException("Este treino já tem registros de execução e não pode ser excluído. "
                    + "Arquive-o para tirá-lo da lista sem perder o histórico.");
        }
        audit.record(userId, userId, AuditAction.WORKOUT_DELETED, Ref.workout(workout.getId()), Map.of("name", workout.getName()));
        workouts.delete(workout);
    }

    // ---------------------------------------------------------------- helpers

    /** Treino próprio, travado. Prescrito do titular = 403 (existe, mas é do profissional). */
    private Workout ownedIndependent(Long userId, Long workoutId) {
        Workout workout = workouts.lockOfOwner(workoutId, userId).orElseThrow(() -> new NotFoundException("Treino", workoutId));
        if (!workout.isIndependent()) {
            throw new AccessDeniedException("Treino prescrito por um profissional: só ele altera. Você pode duplicá-lo como treino próprio.");
        }
        return workout;
    }

    /** Exercícios usáveis num treino próprio: catálogo ou próprios ATIVOS; desativados só se já estavam no treino. */
    private Map<Long, Exercise> usableExercises(Long userId, List<WorkoutExerciseRequest> items, Set<Long> alreadyInWorkout) {
        List<Long> ids = items.stream().map(WorkoutExerciseRequest::exerciseId).distinct().toList();
        Map<Long, Exercise> found = exercises.findUsableByStudent(ids, userId).stream()
                .filter(e -> e.isActive() || alreadyInWorkout.contains(e.getId()))
                .collect(Collectors.toMap(Exercise::getId, Function.identity()));
        for (Long id : ids) if (!found.containsKey(id)) throw new NotFoundException("Exercício", id);
        return found;
    }

    private static void addItems(Workout workout, List<WorkoutExerciseRequest> items, List<LoadUnit> units, Map<Long, Exercise> usable) {
        for (int i = 0; i < items.size(); i++) {
            WorkoutExerciseRequest item = items.get(i);
            workout.addExercise(usable.get(item.exerciseId()), item.sets(), item.repetitions(), item.restSeconds(),
                    units.get(i) == null ? null : item.load(), units.get(i), WorkoutItems.blankToNull(item.notes()));
        }
    }

    private static String copyName(String name) {
        String suffix = " (cópia)";
        return (name.length() + suffix.length() > 120 ? name.substring(0, 120 - suffix.length()) : name) + suffix;
    }

    /** Resolve exercícios de outra biblioteca para a do titular (ver {@link #duplicate}). */
    private final class ExerciseMapper {
        private final Long userId;
        private final Map<Long, Exercise> cache = new HashMap<>();
        private Map<String, Exercise> catalog;
        private Map<String, Exercise> own;
        int created;

        ExerciseMapper(Long userId) {
            this.userId = userId;
        }

        Exercise map(Exercise e) {
            if (e.usableInIndependentWorkoutOf(userId)) return e;
            return cache.computeIfAbsent(e.getId(), id -> resolve(e));
        }

        private Exercise resolve(Exercise e) {
            String key = WorkoutItems.slugify(e.getName());
            if (catalog == null) {
                catalog = new HashMap<>();
                for (Exercise c : exercises.findAllByCatalogSlugIsNotNull()) {
                    if (!c.isActive()) continue;
                    catalog.putIfAbsent(c.getCatalogSlug(), c);
                    catalog.putIfAbsent(WorkoutItems.slugify(c.getName()), c);
                }
                own = new HashMap<>();
                for (Exercise o : exercises.findAllByOwnerUserIdOrderByNameAsc(userId)) {
                    if (o.isActive()) own.putIfAbsent(WorkoutItems.slugify(o.getName()), o);
                }
            }
            Exercise match = catalog.get(key);
            if (match == null) match = own.get(key);
            if (match != null) return match;
            Exercise createdExercise = exercises.save(Exercise.custom(userId, e.getName(), e.getMuscleGroup(), e.getEquipment(), null));
            own.put(key, createdExercise);
            created++;
            audit.record(userId, userId, AuditAction.EXERCISE_CREATED, Ref.none(),
                    Map.of("exerciseId", createdExercise.getId(), "name", createdExercise.getName(), "via", "duplicate"));
            return createdExercise;
        }
    }
}

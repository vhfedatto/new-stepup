package br.com.stepup.execution;

import br.com.stepup.audit.AuditAction;
import br.com.stepup.audit.TrainingAudit;
import br.com.stepup.audit.TrainingAudit.Ref;
import br.com.stepup.common.exception.ConflictException;
import br.com.stepup.common.exception.FieldValidationException;
import br.com.stepup.common.exception.NotFoundException;
import br.com.stepup.execution.dto.ExecutionResponse;
import br.com.stepup.execution.dto.RecordExerciseRequest;
import br.com.stepup.execution.dto.SetRequest;
import br.com.stepup.workout.StudentWorkoutService;
import br.com.stepup.workout.Workout;
import br.com.stepup.workout.WorkoutSession;
import br.com.stepup.workout.WorkoutSessionRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

/**
 * Registro individual da execução (aluno). Toda escrita trava o treino primeiro
 * ({@link StudentWorkoutService#lockedExecutable}), a mesma trava usada pela edição.
 *
 * Fluxo: iniciar (ou retomar) → salvar cada série (progressivo, no servidor) → concluir ou pular cada exercício
 * → finalizar (ou cancelar). Finalizar grava a conclusão em workout_sessions com a mesma idempotência da
 * conclusão original (Idempotency-Key): repetir devolve a mesma conclusão.
 * v0.1.2: vale para treinos próprios e prescritos; séries com carga/RPE/RIR; pular; cancelar.
 */
@Service
@Transactional
public class ExecutionService {

    private final WorkoutExecutionRepository executions;
    private final WorkoutSessionRepository sessions;
    private final StudentWorkoutService studentWorkouts;
    private final TrainingAudit audit;

    public ExecutionService(WorkoutExecutionRepository executions, WorkoutSessionRepository sessions,
                            StudentWorkoutService studentWorkouts, TrainingAudit audit) {
        this.executions = executions;
        this.sessions = sessions;
        this.studentWorkouts = studentWorkouts;
        this.audit = audit;
    }

    /** Execução em andamento do treino, se houver (vazio = "não iniciada"). */
    @Transactional(readOnly = true)
    public Optional<ExecutionResponse> current(Long userId, Long workoutId) {
        Workout workout = studentWorkouts.visible(userId, workoutId);
        return executions.findByWorkoutIdAndStatus(workout.getId(), ExecutionStatus.IN_PROGRESS).map(ExecutionResponse::from);
    }

    /** Inicia ou retoma: se já existe uma em andamento, devolve a mesma (started = false). */
    public Started start(Long userId, Long workoutId) {
        Workout workout = studentWorkouts.lockedExecutable(userId, workoutId);
        Optional<WorkoutExecution> existing = executions.findByWorkoutIdAndStatus(workout.getId(), ExecutionStatus.IN_PROGRESS);
        if (existing.isPresent()) {
            return new Started(ExecutionResponse.from(existing.get()), false);
        }
        if (workout.getExercises().isEmpty()) throw new ConflictException("Este treino não tem exercícios.");
        WorkoutExecution execution = executions.saveAndFlush(WorkoutExecution.start(workout));
        return new Started(ExecutionResponse.from(execution), true);
    }

    public record Started(ExecutionResponse execution, boolean created) {
    }

    /** Registra o exercício inteiro (contrato original com reps, ou séries completas com sets) e marca como feito. */
    public ExecutionResponse record(Long userId, Long workoutId, int position, RecordExerciseRequest req) {
        WorkoutExecution execution = inProgress(userId, workoutId);
        ExecutionExercise item = itemAt(execution, position);
        if (req.sets() != null && !req.sets().isEmpty()) {
            item.replaceSets(SetRequests.toValues(req.sets()));
        } else if (req.reps() != null && !req.reps().isEmpty()) {
            item.mergeReps(req.reps().toArray(Integer[]::new));
        } else {
            throw new FieldValidationException(Map.of("reps", "Informe as repetições de pelo menos uma série"));
        }
        item.complete(note(req.note()));
        return save(execution);
    }

    /** v0.1.2 — salva UMA série (cria a próxima ou atualiza uma existente). Não marca o exercício como feito. */
    public ExecutionResponse saveSet(Long userId, Long workoutId, int position, int setNumber, SetRequest req) {
        WorkoutExecution execution = inProgress(userId, workoutId);
        itemAt(execution, position).saveSet(setNumber, SetRequests.toValues(req), req.durationSeconds());
        return save(execution);
    }

    /** v0.1.2 — remove a última série do exercício. */
    public ExecutionResponse deleteSet(Long userId, Long workoutId, int position, int setNumber) {
        WorkoutExecution execution = inProgress(userId, workoutId);
        itemAt(execution, position).removeSet(setNumber);
        return save(execution);
    }

    /** v0.1.2 — conclui o exercício com as séries já salvas. */
    public ExecutionResponse completeExercise(Long userId, Long workoutId, int position, String note) {
        WorkoutExecution execution = inProgress(userId, workoutId);
        itemAt(execution, position).complete(note(note));
        return save(execution);
    }

    /** v0.1.2 — pula o exercício nesta execução (não conta como feito). */
    public ExecutionResponse skip(Long userId, Long workoutId, int position) {
        WorkoutExecution execution = inProgress(userId, workoutId);
        itemAt(execution, position).skip();
        return save(execution);
    }

    public ExecutionResponse undo(Long userId, Long workoutId, int position) {
        WorkoutExecution execution = inProgress(userId, workoutId);
        itemAt(execution, position).reset();
        return save(execution);
    }

    /**
     * Finaliza. Repetir com a MESMA chave (duplo clique, retry depois de timeout) devolve a mesma conclusão.
     * Exige todos os exercícios registrados ou pulados (pelo menos um feito); senão 409 e nada é gravado.
     */
    public Finished finish(Long userId, Long workoutId, UUID requestId) {
        Workout workout = studentWorkouts.lockedExecutable(userId, workoutId);

        Optional<WorkoutSession> replay = sessions.findByWorkoutIdAndRequestId(workout.getId(), requestId);
        if (replay.isPresent()) {
            WorkoutExecution done = executions.findAllBySessionIdIn(List.of(replay.get().getId())).stream().findFirst()
                    .orElseThrow(() -> new ConflictException("Esta chave já foi usada numa conclusão sem registro por exercício."));
            return new Finished(ExecutionResponse.from(done), false);
        }

        WorkoutExecution execution = executions.findByWorkoutIdAndStatus(workout.getId(), ExecutionStatus.IN_PROGRESS)
                .orElseThrow(() -> new ConflictException("Nenhum treino em andamento. Inicie o treino para registrar os exercícios."));
        if (!execution.allDone()) {
            long done = execution.getExercises().stream().filter(e -> e.isDone() || e.isSkipped()).count();
            if (done == execution.getExercises().size()) {
                throw new ConflictException("Registre pelo menos um exercício para finalizar, ou cancele o treino.");
            }
            throw new ConflictException("Registre todos os exercícios antes de finalizar (" + done + " de "
                    + execution.getExercises().size() + ").");
        }
        sessions.insertIfAbsent(workout.getId(), requestId);
        WorkoutSession session = sessions.findByWorkoutIdAndRequestId(workout.getId(), requestId)
                .orElseThrow(() -> new IllegalStateException("Conclusão não encontrada após o INSERT"));
        execution.complete(session.getId(), session.getCompletedAt());
        WorkoutExecution saved = executions.saveAndFlush(execution);
        long doneCount = saved.getExercises().stream().filter(ExecutionExercise::isDone).count();
        long sets = saved.getExercises().stream().filter(ExecutionExercise::isDone).mapToLong(e -> e.getSets().size()).sum();
        audit.record(userId, userId, AuditAction.EXECUTION_COMPLETED, Ref.execution(workout.getId(), saved.getId()),
                Map.of("workoutName", saved.getWorkoutName(), "exercisesDone", doneCount, "sets", sets));
        return new Finished(ExecutionResponse.from(saved), true);
    }

    public record Finished(ExecutionResponse execution, boolean created) {
    }

    /** v0.1.2 — descarta a execução em andamento. O registro fica (CANCELLED) e não conta como treino feito. */
    public ExecutionResponse cancel(Long userId, Long workoutId) {
        WorkoutExecution execution = inProgress(userId, workoutId);
        execution.cancel();
        WorkoutExecution saved = executions.saveAndFlush(execution);
        audit.record(userId, userId, AuditAction.EXECUTION_CANCELLED, Ref.execution(workoutId, saved.getId()),
                Map.of("workoutName", saved.getWorkoutName()));
        return ExecutionResponse.from(saved);
    }

    private ExecutionResponse save(WorkoutExecution execution) {
        execution.touch();
        return ExecutionResponse.from(executions.saveAndFlush(execution));
    }

    private WorkoutExecution inProgress(Long userId, Long workoutId) {
        Workout workout = studentWorkouts.lockedExecutable(userId, workoutId);
        return executions.findByWorkoutIdAndStatus(workout.getId(), ExecutionStatus.IN_PROGRESS)
                .orElseThrow(() -> new ConflictException("Nenhum treino em andamento. Inicie o treino para registrar os exercícios."));
    }

    private static ExecutionExercise itemAt(WorkoutExecution execution, int position) {
        ExecutionExercise item = execution.exerciseAt(position);
        if (item == null) throw new NotFoundException("Exercício do treino", (long) position);
        return item;
    }

    private static String note(String raw) {
        return raw == null || raw.isBlank() ? null : raw.trim();
    }
}

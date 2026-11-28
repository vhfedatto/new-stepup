package br.com.stepup.execution;

import br.com.stepup.common.exception.ConflictException;
import br.com.stepup.common.exception.NotFoundException;
import br.com.stepup.execution.dto.ExecutionResponse;
import br.com.stepup.execution.dto.RecordExerciseRequest;
import br.com.stepup.workout.StudentWorkoutService;
import br.com.stepup.workout.Workout;
import br.com.stepup.workout.WorkoutRepository;
import br.com.stepup.workout.WorkoutSession;
import br.com.stepup.workout.WorkoutSessionRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

/**
 * Registro individual da execução (aluno). Toda escrita trava o treino primeiro
 * ({@link StudentWorkoutService#lockedForStudent}), a mesma trava usada pela edição do personal.
 *
 * Fluxo: iniciar (ou retomar) → registrar cada exercício (ação explícita) → finalizar.
 * Finalizar exige todos os exercícios registrados e grava a conclusão em workout_sessions com a mesma
 * idempotência da conclusão original (Idempotency-Key): repetir devolve a mesma conclusão.
 */
@Service
@Transactional
public class ExecutionService {

    private final WorkoutExecutionRepository executions;
    private final WorkoutSessionRepository sessions;
    private final WorkoutRepository workouts;
    private final StudentWorkoutService studentWorkouts;

    public ExecutionService(WorkoutExecutionRepository executions, WorkoutSessionRepository sessions,
                            WorkoutRepository workouts, StudentWorkoutService studentWorkouts) {
        this.executions = executions;
        this.sessions = sessions;
        this.workouts = workouts;
        this.studentWorkouts = studentWorkouts;
    }

    /** Execução em andamento do treino, se houver (vazio = "não iniciada"). */
    @Transactional(readOnly = true)
    public Optional<ExecutionResponse> current(Long userId, Long workoutId) {
        Workout workout = workouts.findByIdAndStudentIdInAndActiveTrue(workoutId, studentWorkouts.linkIds(userId))
                .orElseThrow(() -> new NotFoundException("Treino", workoutId));
        return executions.findByWorkoutIdAndStatus(workout.getId(), ExecutionStatus.IN_PROGRESS).map(ExecutionResponse::from);
    }

    /** Inicia ou retoma: se já existe uma em andamento, devolve a mesma (started = false). */
    public Started start(Long userId, Long workoutId) {
        Workout workout = studentWorkouts.lockedForStudent(userId, workoutId);
        Optional<WorkoutExecution> existing = executions.findByWorkoutIdAndStatus(workout.getId(), ExecutionStatus.IN_PROGRESS);
        if (existing.isPresent()) {
            return new Started(ExecutionResponse.from(existing.get()), false);
        }
        WorkoutExecution execution = executions.saveAndFlush(WorkoutExecution.start(workout));
        return new Started(ExecutionResponse.from(execution), true);
    }

    public record Started(ExecutionResponse execution, boolean created) {
    }

    public ExecutionResponse record(Long userId, Long workoutId, int position, RecordExerciseRequest req) {
        WorkoutExecution execution = inProgress(userId, workoutId);
        ExecutionExercise item = itemAt(execution, position);
        String note = req.note() == null || req.note().isBlank() ? null : req.note().trim();
        item.record(req.reps().toArray(Integer[]::new), note);
        return ExecutionResponse.from(executions.saveAndFlush(execution));
    }

    public ExecutionResponse undo(Long userId, Long workoutId, int position) {
        WorkoutExecution execution = inProgress(userId, workoutId);
        itemAt(execution, position).reset();
        return ExecutionResponse.from(executions.saveAndFlush(execution));
    }

    /**
     * Finaliza. Repetir com a MESMA chave (duplo clique, retry depois de timeout) devolve a mesma conclusão.
     * Sem todos os exercícios registrados → 409 e nada é gravado.
     */
    public Finished finish(Long userId, Long workoutId, UUID requestId) {
        Workout workout = studentWorkouts.lockedForStudent(userId, workoutId);

        Optional<WorkoutSession> replay = sessions.findByWorkoutIdAndRequestId(workout.getId(), requestId);
        if (replay.isPresent()) {
            WorkoutExecution done = executions.findAllBySessionIdIn(List.of(replay.get().getId())).stream().findFirst()
                    .orElseThrow(() -> new ConflictException("Esta chave já foi usada numa conclusão sem registro por exercício."));
            return new Finished(ExecutionResponse.from(done), false);
        }

        WorkoutExecution execution = executions.findByWorkoutIdAndStatus(workout.getId(), ExecutionStatus.IN_PROGRESS)
                .orElseThrow(() -> new ConflictException("Nenhum treino em andamento. Inicie o treino para registrar os exercícios."));
        if (!execution.allDone()) {
            long done = execution.getExercises().stream().filter(ExecutionExercise::isDone).count();
            throw new ConflictException("Registre todos os exercícios antes de finalizar (" + done + " de "
                    + execution.getExercises().size() + ").");
        }
        sessions.insertIfAbsent(workout.getId(), requestId);
        WorkoutSession session = sessions.findByWorkoutIdAndRequestId(workout.getId(), requestId)
                .orElseThrow(() -> new IllegalStateException("Conclusão não encontrada após o INSERT"));
        execution.complete(session.getId(), session.getCompletedAt());
        return new Finished(ExecutionResponse.from(executions.saveAndFlush(execution)), true);
    }

    public record Finished(ExecutionResponse execution, boolean created) {
    }

    private WorkoutExecution inProgress(Long userId, Long workoutId) {
        Workout workout = studentWorkouts.lockedForStudent(userId, workoutId);
        return executions.findByWorkoutIdAndStatus(workout.getId(), ExecutionStatus.IN_PROGRESS)
                .orElseThrow(() -> new ConflictException("Nenhum treino em andamento. Inicie o treino para registrar os exercícios."));
    }

    private static ExecutionExercise itemAt(WorkoutExecution execution, int position) {
        ExecutionExercise item = execution.exerciseAt(position);
        if (item == null) throw new NotFoundException("Exercício do treino", (long) position);
        return item;
    }
}

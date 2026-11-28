package br.com.stepup.execution;

import br.com.stepup.workout.Workout;
import br.com.stepup.workout.WorkoutExercise;
import jakarta.persistence.*;

import java.time.Instant;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;

/**
 * Execução de um treino pelo aluno (V10). Ao iniciar, cada item da prescrição é COPIADO para
 * {@link ExecutionExercise}: o registro histórico continua refletindo o que foi prescrito e feito, mesmo
 * que o treino seja editado depois. Ao finalizar, a conclusão é uma {@code workout_sessions} (sessionId).
 */
@Entity
@Table(name = "workout_executions")
public class WorkoutExecution {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "workout_id", nullable = false, updatable = false)
    private Workout workout;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 12)
    private ExecutionStatus status = ExecutionStatus.IN_PROGRESS;

    @Column(name = "started_at", nullable = false, updatable = false)
    private Instant startedAt;

    @Column(name = "completed_at")
    private Instant completedAt;

    @Column(name = "session_id")
    private Long sessionId;

    @OneToMany(mappedBy = "execution", cascade = CascadeType.ALL, orphanRemoval = true)
    @OrderBy("position ASC")
    private List<ExecutionExercise> exercises = new ArrayList<>();

    /** Exigido pelo JPA. */
    protected WorkoutExecution() {
    }

    /** Snapshot da prescrição atual do treino, na ordem de execução. */
    public static WorkoutExecution start(Workout workout) {
        WorkoutExecution execution = new WorkoutExecution();
        execution.workout = workout;
        execution.startedAt = Instant.now();
        for (WorkoutExercise item : workout.getExercises()) {
            execution.exercises.add(new ExecutionExercise(execution, item));
        }
        return execution;
    }

    public boolean allDone() {
        return !exercises.isEmpty() && exercises.stream().allMatch(ExecutionExercise::isDone);
    }

    public void complete(Long sessionId, Instant completedAt) {
        this.status = ExecutionStatus.COMPLETED;
        this.sessionId = sessionId;
        this.completedAt = completedAt;
    }

    public ExecutionExercise exerciseAt(int position) {
        return exercises.stream().filter(e -> e.getPosition() == position).findFirst().orElse(null);
    }

    public Long getId() { return id; }
    public Workout getWorkout() { return workout; }
    public ExecutionStatus getStatus() { return status; }
    public Instant getStartedAt() { return startedAt; }
    public Instant getCompletedAt() { return completedAt; }
    public Long getSessionId() { return sessionId; }
    public List<ExecutionExercise> getExercises() { return Collections.unmodifiableList(exercises); }
}

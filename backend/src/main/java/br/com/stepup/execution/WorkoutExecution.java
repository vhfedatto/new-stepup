package br.com.stepup.execution;

import br.com.stepup.workout.Workout;
import br.com.stepup.workout.WorkoutExercise;
import br.com.stepup.workout.WorkoutOrigin;
import jakarta.persistence.*;

import java.time.Instant;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;

/**
 * Execução de um treino pelo aluno (V10). Ao iniciar, cada item da prescrição é COPIADO para
 * {@link ExecutionExercise}: o registro histórico continua refletindo o que foi prescrito e feito, mesmo
 * que o treino seja editado depois. Ao finalizar, a conclusão é uma {@code workout_sessions} (sessionId).
 * v0.1.2: titular (FK composta com o treino), snapshot do nome/origem/autor/descrição e cancelamento.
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

    @Column(name = "owner_user_id", nullable = false, updatable = false)
    private Long ownerUserId;

    @Column(name = "workout_name", nullable = false, updatable = false, length = 120)
    private String workoutName;

    @Enumerated(EnumType.STRING)
    @Column(name = "workout_origin", nullable = false, updatable = false, length = 12)
    private WorkoutOrigin workoutOrigin;

    @Column(name = "workout_author_user_id", nullable = false, updatable = false)
    private Long workoutAuthorUserId;

    @Column(name = "workout_description", updatable = false, length = 1000)
    private String workoutDescription;

    @Column(name = "snapshot_backfilled", nullable = false, updatable = false)
    private boolean snapshotBackfilled;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 12)
    private ExecutionStatus status = ExecutionStatus.IN_PROGRESS;

    @Column(name = "started_at", nullable = false, updatable = false)
    private Instant startedAt;

    @Column(name = "completed_at")
    private Instant completedAt;

    @Column(name = "cancelled_at")
    private Instant cancelledAt;

    @Column(name = "updated_at")
    private Instant updatedAt;

    @Column(name = "session_id")
    private Long sessionId;

    @OneToMany(mappedBy = "execution", cascade = CascadeType.ALL, orphanRemoval = true)
    @OrderBy("position ASC")
    @org.hibernate.annotations.BatchSize(size = 50)
    private List<ExecutionExercise> exercises = new ArrayList<>();

    /** Exigido pelo JPA. */
    protected WorkoutExecution() {
    }

    /** Snapshot da prescrição atual do treino, na ordem de execução. */
    public static WorkoutExecution start(Workout workout) {
        WorkoutExecution execution = new WorkoutExecution();
        execution.workout = workout;
        execution.ownerUserId = workout.getOwnerUserId();
        execution.workoutName = workout.getName();
        execution.workoutOrigin = workout.getOrigin();
        execution.workoutAuthorUserId = workout.getAuthorUserId();
        execution.workoutDescription = workout.getDescription();
        execution.startedAt = Instant.now();
        execution.updatedAt = execution.startedAt;
        for (WorkoutExercise item : workout.getExercises()) {
            execution.exercises.add(new ExecutionExercise(execution, item));
        }
        return execution;
    }

    /** Pode finalizar: todos registrados ou pulados, com pelo menos um feito. */
    public boolean allDone() {
        return !exercises.isEmpty() && exercises.stream().allMatch(e -> e.isDone() || e.isSkipped())
                && exercises.stream().anyMatch(ExecutionExercise::isDone);
    }

    public void complete(Long sessionId, Instant completedAt) {
        this.status = ExecutionStatus.COMPLETED;
        this.sessionId = sessionId;
        this.completedAt = completedAt;
        touch();
    }

    public void cancel() {
        this.status = ExecutionStatus.CANCELLED;
        this.cancelledAt = Instant.now();
        touch();
    }

    public void touch() {
        this.updatedAt = Instant.now();
    }

    public ExecutionExercise exerciseAt(int position) {
        return exercises.stream().filter(e -> e.getPosition() == position).findFirst().orElse(null);
    }

    public Long getId() { return id; }
    public Workout getWorkout() { return workout; }
    public Long getOwnerUserId() { return ownerUserId; }
    public String getWorkoutName() { return workoutName; }
    public WorkoutOrigin getWorkoutOrigin() { return workoutOrigin; }
    public Long getWorkoutAuthorUserId() { return workoutAuthorUserId; }
    public String getWorkoutDescription() { return workoutDescription; }
    public boolean isSnapshotBackfilled() { return snapshotBackfilled; }
    public ExecutionStatus getStatus() { return status; }
    public Instant getStartedAt() { return startedAt; }
    public Instant getCompletedAt() { return completedAt; }
    public Instant getCancelledAt() { return cancelledAt; }
    public Instant getUpdatedAt() { return updatedAt; }
    public Long getSessionId() { return sessionId; }
    public List<ExecutionExercise> getExercises() { return Collections.unmodifiableList(exercises); }
}

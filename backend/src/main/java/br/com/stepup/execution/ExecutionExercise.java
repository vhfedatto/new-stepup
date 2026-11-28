package br.com.stepup.execution;

import br.com.stepup.workout.WorkoutExercise;
import jakarta.persistence.*;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

import java.time.Instant;

/**
 * Um exercício dentro de uma execução: prescrição copiada (snapshot) + o que o aluno realmente fez.
 * performedReps = repetições de cada série realizada (tamanho = séries feitas). null = pendente.
 * Pré-preencher a tela com a prescrição NÃO registra nada: só {@link #record} marca como feito.
 */
@Entity
@Table(name = "execution_exercises")
public class ExecutionExercise {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "execution_id", nullable = false, updatable = false)
    private WorkoutExecution execution;

    @Column(nullable = false, updatable = false)
    private int position;

    @Column(name = "exercise_id", nullable = false, updatable = false)
    private Long exerciseId;

    @Column(name = "exercise_name", nullable = false, updatable = false, length = 120)
    private String exerciseName;

    @Column(name = "muscle_group", updatable = false, length = 60)
    private String muscleGroup;

    @Column(name = "prescribed_sets", nullable = false, updatable = false)
    private int prescribedSets;

    @Column(name = "prescribed_reps", nullable = false, updatable = false)
    private int prescribedReps;

    @Column(name = "prescribed_rest", updatable = false)
    private Integer prescribedRest;

    @JdbcTypeCode(SqlTypes.ARRAY)
    @Column(name = "performed_reps", columnDefinition = "integer[]")
    private Integer[] performedReps;

    @Column(length = 300)
    private String note;

    @Column(name = "completed_at")
    private Instant completedAt;

    /** Exigido pelo JPA. */
    protected ExecutionExercise() {
    }

    ExecutionExercise(WorkoutExecution execution, WorkoutExercise prescribed) {
        this.execution = execution;
        this.position = prescribed.getPosition();
        this.exerciseId = prescribed.getExercise().getId();
        this.exerciseName = prescribed.getExercise().getName();
        this.muscleGroup = prescribed.getExercise().getMuscleGroup();
        this.prescribedSets = prescribed.getSets();
        this.prescribedReps = prescribed.getRepetitions();
        this.prescribedRest = prescribed.getRestSeconds();
    }

    /** Ação explícita do aluno: registra as repetições de cada série feita (pode diferir do prescrito). */
    public void record(Integer[] repsPerSet, String note) {
        this.performedReps = repsPerSet.clone();
        this.note = note;
        this.completedAt = Instant.now();
    }

    /** Desfaz o registro (volta a pendente) enquanto a execução está em andamento. */
    public void reset() {
        this.performedReps = null;
        this.note = null;
        this.completedAt = null;
    }

    public boolean isDone() {
        return completedAt != null;
    }

    public int totalReps() {
        if (performedReps == null) return 0;
        int total = 0;
        for (Integer r : performedReps) total += r;
        return total;
    }

    public Long getId() { return id; }
    public WorkoutExecution getExecution() { return execution; }
    public int getPosition() { return position; }
    public Long getExerciseId() { return exerciseId; }
    public String getExerciseName() { return exerciseName; }
    public String getMuscleGroup() { return muscleGroup; }
    public int getPrescribedSets() { return prescribedSets; }
    public int getPrescribedReps() { return prescribedReps; }
    public Integer getPrescribedRest() { return prescribedRest; }
    public Integer[] getPerformedReps() { return performedReps == null ? null : performedReps.clone(); }
    public String getNote() { return note; }
    public Instant getCompletedAt() { return completedAt; }
}

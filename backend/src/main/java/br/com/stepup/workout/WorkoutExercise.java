package br.com.stepup.workout;

import br.com.stepup.exercise.Exercise;
import jakarta.persistence.*;

import java.math.BigDecimal;

/**
 * Item do treino. Regras (posição única, séries/reps > 0, descanso >= 0, carga) também têm CHECK no banco.
 * v0.1.2: carga planejada opcional (valor + unidade originais) e observação por exercício.
 */
@Entity
@Table(name = "workout_exercises")
public class WorkoutExercise {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "workout_id", nullable = false, updatable = false)
    private Workout workout;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "exercise_id", nullable = false)
    private Exercise exercise;

    /**
     * Personal do treino, copiado dele (NULL no independente). Faz parte das FKs compostas (V6) e do trigger
     * tr_workout_exercises_owner_guard (V13): o banco recusa exercício de outro dono.
     */
    @Column(name = "personal_id", updatable = false)
    private Long personalId;

    @Column(nullable = false)
    private int position;

    @Column(nullable = false)
    private int sets;

    @Column(nullable = false)
    private int repetitions;

    @Column(name = "rest_seconds")
    private Integer restSeconds;

    @Column(name = "load_value", precision = 6, scale = 2)
    private BigDecimal loadValue;

    @Enumerated(EnumType.STRING)
    @Column(name = "load_unit", length = 2)
    private LoadUnit loadUnit;

    @Column(length = 300)
    private String notes;

    /** Exigido pelo JPA. */
    protected WorkoutExercise() {
    }

    WorkoutExercise(Workout workout, Exercise exercise, int position, int sets, int repetitions, Integer restSeconds,
                    BigDecimal loadValue, LoadUnit loadUnit, String notes) {
        this.workout = workout;
        this.exercise = exercise;
        this.personalId = workout.getPersonalId();
        this.position = position;
        this.sets = sets;
        this.repetitions = repetitions;
        this.restSeconds = restSeconds;
        this.loadValue = loadValue;
        this.loadUnit = loadUnit;
        this.notes = notes;
    }

    public Long getId() { return id; }
    public Workout getWorkout() { return workout; }
    public Exercise getExercise() { return exercise; }
    public Long getPersonalId() { return personalId; }
    public int getPosition() { return position; }
    public int getSets() { return sets; }
    public int getRepetitions() { return repetitions; }
    public Integer getRestSeconds() { return restSeconds; }
    public BigDecimal getLoadValue() { return loadValue; }
    public LoadUnit getLoadUnit() { return loadUnit; }
    public String getNotes() { return notes; }
}

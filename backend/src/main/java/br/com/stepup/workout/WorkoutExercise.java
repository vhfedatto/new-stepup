package br.com.stepup.workout;

import br.com.stepup.exercise.Exercise;
import jakarta.persistence.*;

/** Item do treino. Regras (posição única, séries/reps > 0, descanso >= 0) também têm CHECK no banco (V4). */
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
     * Dono do treino, copiado dele. Faz parte das duas FKs compostas (V6): o banco recusa
     * o item se o exercício não for do mesmo personal que o treino.
     */
    @Column(name = "personal_id", nullable = false, updatable = false)
    private Long personalId;

    @Column(nullable = false)
    private int position;

    @Column(nullable = false)
    private int sets;

    @Column(nullable = false)
    private int repetitions;

    @Column(name = "rest_seconds")
    private Integer restSeconds;

    /** Exigido pelo JPA. */
    protected WorkoutExercise() {
    }

    WorkoutExercise(Workout workout, Exercise exercise, int position, int sets, int repetitions, Integer restSeconds) {
        this.workout = workout;
        this.exercise = exercise;
        this.personalId = workout.getPersonalId();
        this.position = position;
        this.sets = sets;
        this.repetitions = repetitions;
        this.restSeconds = restSeconds;
    }

    public Long getId() { return id; }
    public Workout getWorkout() { return workout; }
    public Exercise getExercise() { return exercise; }
    public Long getPersonalId() { return personalId; }
    public int getPosition() { return position; }
    public int getSets() { return sets; }
    public int getRepetitions() { return repetitions; }
    public Integer getRestSeconds() { return restSeconds; }
}

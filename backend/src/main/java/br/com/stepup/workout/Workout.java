package br.com.stepup.workout;

import br.com.stepup.exercise.Exercise;
import br.com.stepup.student.Student;
import jakarta.persistence.*;

import java.time.Instant;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;

/**
 * Treino montado por um personal para UM aluno dele. Os itens são parte do agregado
 * (salvos em cascata junto com o treino).
 *
 * Ciclo de vida (v0.1.7): {@code active = false} significa ARQUIVADO — o aluno deixa de ver e de
 * concluir, o personal continua consultando e as conclusões ficam. Exclusão física só existe para
 * treino sem nenhuma conclusão (ver WorkoutService#deletePermanently).
 */
@Entity
@Table(name = "workouts")
public class Workout {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "personal_id", nullable = false, updatable = false)
    private Long personalId;

    /** FK composta (student_id, personal_id) no banco garante que o aluno é deste personal. */
    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "student_id", nullable = false, updatable = false)
    private Student student;

    @Column(nullable = false, length = 120)
    private String name;

    @Column(nullable = false)
    private boolean active = true;

    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    @OneToMany(mappedBy = "workout", cascade = CascadeType.ALL, orphanRemoval = true)
    @OrderBy("position ASC")
    private List<WorkoutExercise> exercises = new ArrayList<>();

    /** Exigido pelo JPA. */
    protected Workout() {
    }

    public Workout(Long personalId, Student student, String name) {
        this.personalId = personalId;
        this.student = student;
        this.name = name;
    }

    /** A posição segue a ordem de inclusão (1, 2, 3...), única dentro do treino. */
    public void addExercise(Exercise exercise, int sets, int repetitions, Integer restSeconds) {
        exercises.add(new WorkoutExercise(this, exercise, exercises.size() + 1, sets, repetitions, restSeconds));
    }

    /** Arquiva (antigo "desativar"): some para o aluno; histórico preservado. */
    public void deactivate() {
        this.active = false;
    }

    public void restore() {
        this.active = true;
    }

    public void rename(String name) {
        this.name = name;
    }

    /**
     * Remove todos os itens (orphanRemoval apaga no flush). Quem chama precisa dar flush ANTES de
     * adicionar os novos: a posição é única por treino e o Hibernate insere antes de apagar.
     */
    public void clearExercises() {
        exercises.clear();
    }

    @PrePersist
    void onCreate() {
        this.createdAt = Instant.now();
    }

    public Long getId() { return id; }
    public Long getPersonalId() { return personalId; }
    public Student getStudent() { return student; }
    public String getName() { return name; }
    public boolean isActive() { return active; }
    public Instant getCreatedAt() { return createdAt; }
    public List<WorkoutExercise> getExercises() { return Collections.unmodifiableList(exercises); }
}

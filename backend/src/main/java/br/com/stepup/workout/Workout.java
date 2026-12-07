package br.com.stepup.workout;

import br.com.stepup.exercise.Exercise;
import br.com.stepup.student.Student;
import br.com.stepup.user.User;
import jakarta.persistence.*;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;

/**
 * Treino. v0.1.2: separa TITULAR (ownerUserId: o aluno, sempre), AUTOR (authorUserId), ORIGEM e o PROFISSIONAL
 * responsável (personalId + vínculo {@code student}, só nos prescritos). Titular, autor e origem nunca mudam
 * (trigger tr_workouts_authorship_immutable). Os itens são parte do agregado (salvos em cascata).
 *
 * Ciclo de vida: {@code active = false} = ARQUIVADO (histórico preservado). Exclusão física só sem histórico.
 */
@Entity
@Table(name = "workouts")
public class Workout {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    /** Personal responsável (só PRESCRIBED). */
    @Column(name = "personal_id", updatable = false)
    private Long personalId;

    /** Vínculo do prescrito. FK composta (student_id, personal_id, owner_user_id) no banco. */
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "student_id", updatable = false)
    private Student student;

    @Column(name = "owner_user_id", nullable = false, updatable = false)
    private Long ownerUserId;

    @Column(name = "author_user_id", nullable = false, updatable = false)
    private Long authorUserId;

    /** Só leitura: nome do autor nas respostas. */
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "author_user_id", insertable = false, updatable = false)
    private User author;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, updatable = false, length = 12)
    private WorkoutOrigin origin;

    @Column(nullable = false, length = 120)
    private String name;

    @Column(length = 1000)
    private String description;

    @Column(name = "copied_from_workout_id", updatable = false)
    private Long copiedFromWorkoutId;

    @Column(nullable = false)
    private boolean active = true;

    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    @Column(name = "updated_at")
    private Instant updatedAt;

    @OneToMany(mappedBy = "workout", cascade = CascadeType.ALL, orphanRemoval = true)
    @OrderBy("position ASC")
    private List<WorkoutExercise> exercises = new ArrayList<>();

    /** Exigido pelo JPA. */
    protected Workout() {
    }

    /** Prescrito por um personal a um vínculo dele. Titular = usuário do vínculo; autor = personal. */
    public Workout(Long personalId, Student student, String name) {
        this.personalId = personalId;
        this.student = student;
        this.ownerUserId = student.getUser().getId();
        this.authorUserId = personalId;
        this.origin = WorkoutOrigin.PRESCRIBED;
        this.name = name;
    }

    /** v0.1.2 — criado pelo próprio aluno (titular e autor). copiedFrom = treino de origem de uma duplicação. */
    public static Workout independent(Long ownerUserId, String name, String description, Long copiedFrom) {
        Workout w = new Workout();
        w.ownerUserId = ownerUserId;
        w.authorUserId = ownerUserId;
        w.origin = WorkoutOrigin.INDEPENDENT;
        w.name = name;
        w.description = description;
        w.copiedFromWorkoutId = copiedFrom;
        return w;
    }

    /** A posição segue a ordem de inclusão (1, 2, 3...), única dentro do treino. */
    public void addExercise(Exercise exercise, int sets, int repetitions, Integer restSeconds) {
        addExercise(exercise, sets, repetitions, restSeconds, null, null, null);
    }

    public void addExercise(Exercise exercise, int sets, int repetitions, Integer restSeconds,
                            BigDecimal loadValue, LoadUnit loadUnit, String notes) {
        exercises.add(new WorkoutExercise(this, exercise, exercises.size() + 1, sets, repetitions, restSeconds,
                loadValue, loadUnit, notes));
    }

    /** Arquiva (antigo "desativar"): some da lista de ativos; histórico preservado. */
    public void deactivate() {
        this.active = false;
        touch();
    }

    public void restore() {
        this.active = true;
        touch();
    }

    public void rename(String name) {
        if (!name.equals(this.name)) touch();
        this.name = name;
    }

    public void describe(String description) {
        if (!java.util.Objects.equals(description, this.description)) touch();
        this.description = description;
    }

    /**
     * Remove todos os itens (orphanRemoval apaga no flush). Quem chama precisa dar flush ANTES de
     * adicionar os novos: a posição é única por treino e o Hibernate insere antes de apagar.
     */
    public void clearExercises() {
        exercises.clear();
        touch();
    }

    public boolean isIndependent() {
        return origin == WorkoutOrigin.INDEPENDENT;
    }

    private void touch() {
        this.updatedAt = Instant.now();
    }

    @PrePersist
    void onCreate() {
        this.createdAt = Instant.now();
    }

    public Long getId() { return id; }
    public Long getPersonalId() { return personalId; }
    public Student getStudent() { return student; }
    public Long getOwnerUserId() { return ownerUserId; }
    /** Preenche em memória a associação somente leitura do autor (a coluna persistida é author_user_id). */
    void showAuthor(User user) {
        if (user != null && user.getId() != null && user.getId().equals(authorUserId)) this.author = user;
    }

    public Long getAuthorUserId() { return authorUserId; }
    public User getAuthor() { return author; }
    public WorkoutOrigin getOrigin() { return origin; }
    public String getName() { return name; }
    public String getDescription() { return description; }
    public Long getCopiedFromWorkoutId() { return copiedFromWorkoutId; }
    public boolean isActive() { return active; }
    public Instant getCreatedAt() { return createdAt; }
    public Instant getUpdatedAt() { return updatedAt; }
    public List<WorkoutExercise> getExercises() { return Collections.unmodifiableList(exercises); }
}

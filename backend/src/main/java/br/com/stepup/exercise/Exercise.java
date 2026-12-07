package br.com.stepup.exercise;

import jakarta.persistence.*;

import java.time.Instant;

/**
 * Exercício da biblioteca. v0.1.2: exatamente um dono (CHECK no banco, imutável por trigger):
 *  - {@code personalId}: biblioteca privada de um personal (como antes);
 *  - {@code ownerUserId}: exercício criado pelo próprio aluno;
 *  - {@code catalogSlug}: catálogo global do StepUp (uma linha para todos, criada pela V13).
 * Excluir = desativar (pode estar em treinos e no histórico, que guardam o nome da época).
 */
@Entity
@Table(name = "exercises")
public class Exercise {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    /** Personal dono (FK users.id). Mesmo padrão de Student: id, não relação JPA. */
    @Column(name = "personal_id", updatable = false)
    private Long personalId;

    /** v0.1.2 — aluno dono de um exercício próprio. */
    @Column(name = "owner_user_id", updatable = false)
    private Long ownerUserId;

    /** v0.1.2 — identidade estável do exercício do catálogo global. */
    @Column(name = "catalog_slug", updatable = false, length = 80)
    private String catalogSlug;

    @Column(nullable = false, length = 120)
    private String name;

    @Column(name = "muscle_group", length = 60)
    private String muscleGroup;

    @Column(length = 60)
    private String equipment;

    @Column(length = 1000)
    private String description;

    @Column(nullable = false)
    private boolean active = true;

    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    @Column(name = "updated_at")
    private Instant updatedAt;

    /** Exigido pelo JPA. */
    protected Exercise() {
    }

    /** Exercício da biblioteca do personal. */
    public Exercise(Long personalId, String name, String muscleGroup, String description) {
        this.personalId = personalId;
        this.name = name;
        this.muscleGroup = muscleGroup;
        this.description = description;
    }

    /** v0.1.2 — exercício próprio do aluno. */
    public static Exercise custom(Long ownerUserId, String name, String muscleGroup, String equipment, String description) {
        Exercise e = new Exercise();
        e.ownerUserId = ownerUserId;
        e.name = name;
        e.muscleGroup = muscleGroup;
        e.equipment = equipment;
        e.description = description;
        return e;
    }

    public void update(String name, String muscleGroup, String description) {
        this.name = name;
        this.muscleGroup = muscleGroup;
        this.description = description;
        this.updatedAt = Instant.now();
    }

    public void updateEquipment(String equipment) {
        this.equipment = equipment;
    }

    public void deactivate() {
        this.active = false;
        this.updatedAt = Instant.now();
    }

    public void restore() {
        this.active = true;
        this.updatedAt = Instant.now();
    }

    /** CATALOG (global), CUSTOM (do aluno) ou PROFESSIONAL (biblioteca de um personal). */
    public ExerciseSource source() {
        if (catalogSlug != null) return ExerciseSource.CATALOG;
        if (ownerUserId != null) return ExerciseSource.CUSTOM;
        return ExerciseSource.PROFESSIONAL;
    }

    /** Pode entrar num treino independente deste titular: catálogo ou exercício próprio dele. */
    public boolean usableInIndependentWorkoutOf(Long userId) {
        return catalogSlug != null || (ownerUserId != null && ownerUserId.equals(userId));
    }

    @PrePersist
    void onCreate() {
        this.createdAt = Instant.now();
    }

    public Long getId() { return id; }
    public Long getPersonalId() { return personalId; }
    public Long getOwnerUserId() { return ownerUserId; }
    public String getCatalogSlug() { return catalogSlug; }
    public String getName() { return name; }
    public String getMuscleGroup() { return muscleGroup; }
    public String getEquipment() { return equipment; }
    public String getDescription() { return description; }
    public boolean isActive() { return active; }
    public Instant getCreatedAt() { return createdAt; }
    public Instant getUpdatedAt() { return updatedAt; }
}

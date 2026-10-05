package br.com.stepup.exercise;

import jakarta.persistence.*;

import java.time.Instant;

/** Exercício da biblioteca de um personal. Excluir = desativar (pode estar em treinos antigos). */
@Entity
@Table(name = "exercises")
public class Exercise {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    /** Personal dono (FK users.id). Mesmo padrão de Student: id, não relação JPA. */
    @Column(name = "personal_id", nullable = false, updatable = false)
    private Long personalId;

    @Column(nullable = false, length = 120)
    private String name;

    @Column(name = "muscle_group", length = 60)
    private String muscleGroup;

    @Column(length = 1000)
    private String description;

    @Column(nullable = false)
    private boolean active = true;

    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    /** Exigido pelo JPA. */
    protected Exercise() {
    }

    public Exercise(Long personalId, String name, String muscleGroup, String description) {
        this.personalId = personalId;
        this.name = name;
        this.muscleGroup = muscleGroup;
        this.description = description;
    }

    public void update(String name, String muscleGroup, String description) {
        this.name = name;
        this.muscleGroup = muscleGroup;
        this.description = description;
    }

    public void deactivate() {
        this.active = false;
    }

    @PrePersist
    void onCreate() {
        this.createdAt = Instant.now();
    }

    public Long getId() { return id; }
    public Long getPersonalId() { return personalId; }
    public String getName() { return name; }
    public String getMuscleGroup() { return muscleGroup; }
    public String getDescription() { return description; }
    public boolean isActive() { return active; }
    public Instant getCreatedAt() { return createdAt; }
}

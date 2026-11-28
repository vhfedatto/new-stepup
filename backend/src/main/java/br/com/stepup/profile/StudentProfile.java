package br.com.stepup.profile;

import jakarta.persistence.*;

import java.time.Instant;
import java.time.LocalDate;

/**
 * Ficha do aluno (V9). Pertence ao TITULAR (users.id), não a um vínculo: vale para todos os personais.
 * Peso e altura NÃO ficam aqui: são histórico em {@link BodyMeasurement} (valor atual = registro mais recente).
 */
@Entity
@Table(name = "student_profiles")
public class StudentProfile {

    @Id
    @Column(name = "user_id")
    private Long userId;

    @Column(name = "birth_date")
    private LocalDate birthDate;

    @Enumerated(EnumType.STRING)
    @Column(length = 20)
    private TrainingGoal goal;

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    @Column(name = "updated_by")
    private Long updatedBy;

    /** Exigido pelo JPA. */
    protected StudentProfile() {
    }

    public StudentProfile(Long userId) {
        this.userId = userId;
        this.updatedAt = Instant.now();
    }

    public void update(LocalDate birthDate, TrainingGoal goal, Long byUserId) {
        this.birthDate = birthDate;
        this.goal = goal;
        this.updatedAt = Instant.now();
        this.updatedBy = byUserId;
    }

    public Long getUserId() { return userId; }
    public LocalDate getBirthDate() { return birthDate; }
    public TrainingGoal getGoal() { return goal; }
    public Instant getUpdatedAt() { return updatedAt; }
    public Long getUpdatedBy() { return updatedBy; }
}

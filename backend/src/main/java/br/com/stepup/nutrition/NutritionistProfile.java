package br.com.stepup.nutrition;

import jakarta.persistence.*;

import java.time.Instant;

/**
 * Identificação profissional mínima do NUTRITIONIST (V12). Nome e @username ficam no User (conta).
 * O registro no conselho (ex.: CRN-3 12345) é AUTODECLARADO: o StepUp não tem mecanismo de verificação
 * oficial, então nunca o apresenta como validado.
 */
@Entity
@Table(name = "nutritionist_profiles")
public class NutritionistProfile {

    @Id
    @Column(name = "user_id")
    private Long userId;

    @Column(name = "council_registration", length = 30)
    private String councilRegistration;

    @Column(length = 280)
    private String about;

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    /** Exigido pelo JPA. */
    protected NutritionistProfile() {
    }

    public NutritionistProfile(Long userId) {
        this.userId = userId;
        this.updatedAt = Instant.now();
    }

    public void update(String councilRegistration, String about) {
        this.councilRegistration = councilRegistration;
        this.about = about;
        this.updatedAt = Instant.now();
    }

    public Long getUserId() { return userId; }
    public String getCouncilRegistration() { return councilRegistration; }
    public String getAbout() { return about; }
    public Instant getUpdatedAt() { return updatedAt; }
}

package br.com.stepup.nutrition;

import br.com.stepup.anamnesis.AnamnesisScopes;
import jakarta.persistence.*;

import java.time.Instant;

/**
 * Vínculo aluno ↔ nutricionista (V12). Nasce só do aceite de uma solicitação NUTRITION, SEM nenhuma
 * permissão: o aluno concede, por escopo, o que este nutricionista pode ver (ficha física e partes da
 * anamnese). Encerrar (pelo aluno ou pelo nutricionista) desativa; um novo aceite reativa sem permissões.
 * O nutricionista nunca acessa treinos, execuções ou conclusões por este vínculo.
 */
@Entity
@Table(name = "nutrition_links")
public class NutritionLink {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "student_user_id", nullable = false, updatable = false)
    private Long studentUserId;

    @Column(name = "nutritionist_id", nullable = false, updatable = false)
    private Long nutritionistId;

    @Column(nullable = false)
    private boolean active = true;

    @Column(name = "can_view_measurements", nullable = false)
    private boolean canViewMeasurements;

    @Column(name = "can_view_anamnesis_activity", nullable = false)
    private boolean canViewAnamnesisActivity;

    @Column(name = "can_view_anamnesis_health", nullable = false)
    private boolean canViewAnamnesisHealth;

    @Column(name = "can_view_anamnesis_nutrition", nullable = false)
    private boolean canViewAnamnesisNutrition;

    @Column(name = "permissions_updated_at")
    private Instant permissionsUpdatedAt;

    @Column(name = "permissions_updated_by")
    private Long permissionsUpdatedBy;

    @Column(name = "linked_at", nullable = false)
    private Instant linkedAt;

    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    @Column(name = "ended_at")
    private Instant endedAt;

    @Column(name = "ended_by")
    private Long endedBy;

    /** Exigido pelo JPA. */
    protected NutritionLink() {
    }

    NutritionLink(Long studentUserId, Long nutritionistId) {
        this.studentUserId = studentUserId;
        this.nutritionistId = nutritionistId;
    }

    /** Só o aluno (titular) chama. */
    void setPermissions(boolean measurements, AnamnesisScopes scopes, Long byUserId) {
        this.canViewMeasurements = measurements;
        this.canViewAnamnesisActivity = scopes.activity();
        this.canViewAnamnesisHealth = scopes.health();
        this.canViewAnamnesisNutrition = scopes.nutrition();
        this.permissionsUpdatedAt = Instant.now();
        this.permissionsUpdatedBy = byUserId;
    }

    /** Encerrar revoga tudo na hora: as permissões são zeradas junto (não "voltam" num novo vínculo). */
    void end(Long byUserId) {
        Instant now = Instant.now();
        this.active = false;
        this.endedAt = now;
        this.endedBy = byUserId;
        setPermissions(false, AnamnesisScopes.NONE, byUserId);
    }

    /** Novo aceite sobre um vínculo encerrado: volta ativo e sem nenhuma permissão. */
    void reactivate() {
        this.active = true;
        this.linkedAt = Instant.now();
        this.endedAt = null;
        this.endedBy = null;
        setPermissions(false, AnamnesisScopes.NONE, studentUserId);
    }

    @PrePersist
    void onCreate() {
        Instant now = Instant.now();
        this.createdAt = now;
        this.updatedAt = now;
        if (this.linkedAt == null) this.linkedAt = now;
    }

    @PreUpdate
    void onUpdate() {
        this.updatedAt = Instant.now();
    }

    public Long getId() { return id; }
    public Long getStudentUserId() { return studentUserId; }
    public Long getNutritionistId() { return nutritionistId; }
    public boolean isActive() { return active; }
    public boolean canViewMeasurements() { return active && canViewMeasurements; }
    public AnamnesisScopes anamnesisScopes() {
        return active ? new AnamnesisScopes(canViewAnamnesisActivity, canViewAnamnesisHealth, canViewAnamnesisNutrition) : AnamnesisScopes.NONE;
    }
    public Instant getPermissionsUpdatedAt() { return permissionsUpdatedAt; }
    public Long getPermissionsUpdatedBy() { return permissionsUpdatedBy; }
    /** Aceite que vale agora (a reativação atualiza). */
    public Instant getLinkedAt() { return linkedAt; }
    public Instant getCreatedAt() { return createdAt; }
    public Instant getUpdatedAt() { return updatedAt; }
    public Instant getEndedAt() { return endedAt; }
}

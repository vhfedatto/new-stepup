package br.com.stepup.student;

import br.com.stepup.anamnesis.AnamnesisScopes;
import br.com.stepup.user.User;
import jakarta.persistence.*;

import java.time.Instant;
import java.time.LocalDate;

/**
 * VÍNCULO aluno ↔ personal (v0.1.8: uma conta de aluno pode ter um vínculo por personal).
 * Nome, email, senha e @username ficam no {@link User} (papel STUDENT), que é quem faz login.
 * A ficha física pertence ao titular (student_profiles / body_measurements, por user_id);
 * aqui ficam só as permissões que o aluno concede a ESTE personal. Excluir = desativar o vínculo.
 */
@Entity
@Table(name = "students")
public class Student {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @OneToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "user_id", nullable = false, updatable = false, unique = true)
    private User user;

    /** Personal Trainer dono deste aluno (FK para users.id). Nunca muda depois de criado. */
    @Column(name = "personal_id", nullable = false, updatable = false)
    private Long personalId;

    @Column(length = 20)
    private String phone;

    @Column(name = "birth_date")
    private LocalDate birthDate;

    @Column(length = 500)
    private String notes;

    @Column(nullable = false)
    private boolean active = true;

    /**
     * CREATED = conta criada por este personal; LINKED = conta existente, vinculada por solicitação aceita.
     * Só muda num sentido: CREATED → LINKED quando um vínculo encerrado volta por solicitação ({@link #relink()}).
     */
    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 10)
    private LinkOrigin origin = LinkOrigin.CREATED;

    @Column(name = "can_view_measurements", nullable = false)
    private boolean canViewMeasurements;

    @Column(name = "can_edit_measurements", nullable = false)
    private boolean canEditMeasurements;

    /** v0.1.1 — escopos da anamnese concedidos a este personal (V12). Sempre começam desligados. */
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

    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    /** Exigido pelo JPA. */
    protected Student() {
    }

    /** Conta criada pelo personal: ver/editar a ficha concedidos (o aluno pode revogar). */
    public Student(User user, Long personalId, String phone, LocalDate birthDate, String notes) {
        this.user = user;
        this.personalId = personalId;
        this.phone = phone;
        this.birthDate = birthDate;
        this.notes = notes;
        this.origin = LinkOrigin.CREATED;
        this.canViewMeasurements = true;
        this.canEditMeasurements = true;
    }

    /** Vínculo por solicitação aceita: nenhuma permissão sobre a ficha até o aluno conceder. */
    public static Student linked(User user, Long personalId) {
        Student link = new Student();
        link.user = user;
        link.personalId = personalId;
        link.origin = LinkOrigin.LINKED;
        link.canViewMeasurements = false;
        link.canEditMeasurements = false;
        return link;
    }

    /** Só o aluno (titular) chama. Editar implica visualizar; revogar a visualização revoga a edição. */
    public void setPermissions(boolean view, boolean edit, Long byUserId) {
        this.canViewMeasurements = view || edit;
        this.canEditMeasurements = edit;
        this.permissionsUpdatedAt = Instant.now();
        this.permissionsUpdatedBy = byUserId;
    }

    /** v0.1.1 — só o aluno (titular) chama. Independente das permissões da ficha física. */
    public void setAnamnesisScopes(AnamnesisScopes scopes, Long byUserId) {
        this.canViewAnamnesisActivity = scopes.activity();
        this.canViewAnamnesisHealth = scopes.health();
        this.canViewAnamnesisNutrition = scopes.nutrition();
        this.permissionsUpdatedAt = Instant.now();
        this.permissionsUpdatedBy = byUserId;
    }

    /**
     * Novo vínculo aceito sobre um vínculo antigo encerrado: reativa sem permissões sobre a ficha.
     * v0.1.10: passa a valer como LINKED. A conta seguiu ativa sem este personal (pertence ao aluno) e voltou
     * por consentimento: o personal não recupera o poder de trocar nome, e-mail ou senha, e encerrar o
     * vínculo de novo não desativa o login.
     */
    public void relink() {
        this.active = true;
        this.origin = LinkOrigin.LINKED;
        this.canViewMeasurements = false;
        this.canEditMeasurements = false;
        this.canViewAnamnesisActivity = false;
        this.canViewAnamnesisHealth = false;
        this.canViewAnamnesisNutrition = false;
        this.permissionsUpdatedAt = Instant.now();
        this.permissionsUpdatedBy = user.getId();
    }

    /** Atualiza apenas o perfil. id, user, personalId e createdAt ficam protegidos. */
    public void update(String phone, LocalDate birthDate, String notes) {
        this.phone = phone;
        this.birthDate = birthDate;
        this.notes = notes;
    }

    /**
     * Encerra o vínculo. O login só é desativado se {@code deactivateAccount} (decidido pelo service:
     * conta criada por este personal e sem outros vínculos ativos). Treinos e conclusões ficam no banco.
     */
    public void deactivate(boolean deactivateAccount) {
        this.active = false;
        if (deactivateAccount) {
            this.user.deactivate();
        }
    }

    @PrePersist
    void onCreate() {
        Instant now = Instant.now();
        this.createdAt = now;
        this.updatedAt = now;
    }

    @PreUpdate
    void onUpdate() {
        this.updatedAt = Instant.now();
    }

    public Long getId() { return id; }
    public User getUser() { return user; }
    public Long getPersonalId() { return personalId; }
    public String getPhone() { return phone; }
    public LocalDate getBirthDate() { return birthDate; }
    public String getNotes() { return notes; }
    public boolean isActive() { return active; }
    public LinkOrigin getOrigin() { return origin; }
    public boolean canViewMeasurements() { return active && canViewMeasurements; }
    public boolean canEditMeasurements() { return active && canEditMeasurements; }
    /** Vínculo encerrado não concede nada. */
    public AnamnesisScopes anamnesisScopes() {
        return active ? new AnamnesisScopes(canViewAnamnesisActivity, canViewAnamnesisHealth, canViewAnamnesisNutrition) : AnamnesisScopes.NONE;
    }
    public Instant getPermissionsUpdatedAt() { return permissionsUpdatedAt; }
    public Long getPermissionsUpdatedBy() { return permissionsUpdatedBy; }
    public Instant getCreatedAt() { return createdAt; }
    public Instant getUpdatedAt() { return updatedAt; }
}

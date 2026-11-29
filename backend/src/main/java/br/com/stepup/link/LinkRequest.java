package br.com.stepup.link;

import jakarta.persistence.*;

import java.time.Instant;

/**
 * Solicitação de vínculo de um personal para uma conta de aluno existente (V9).
 * No máximo uma PENDING por par (índice parcial único no banco). O aluno aceita ou recusa;
 * o personal pode cancelar enquanto pendente. Nada é apagado: o status registra o desfecho.
 */
@Entity
@Table(name = "link_requests")
public class LinkRequest {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    /** Profissional que solicitou (personal ou, com kind = NUTRITION, nutricionista). Nome da coluna mantido (V9). */
    @Column(name = "personal_id", nullable = false, updatable = false)
    private Long personalId;

    @Column(name = "student_user_id", nullable = false, updatable = false)
    private Long studentUserId;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 10)
    private LinkRequestStatus status = LinkRequestStatus.PENDING;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 10, updatable = false)
    private LinkKind kind = LinkKind.TRAINING;

    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    @Column(name = "responded_at")
    private Instant respondedAt;

    /** Exigido pelo JPA. */
    protected LinkRequest() {
    }

    public LinkRequest(Long personalId, Long studentUserId) {
        this(LinkKind.TRAINING, personalId, studentUserId);
    }

    public LinkRequest(LinkKind kind, Long professionalId, Long studentUserId) {
        this.kind = kind;
        this.personalId = professionalId;
        this.studentUserId = studentUserId;
        this.createdAt = Instant.now();
    }

    public boolean isPending() {
        return status == LinkRequestStatus.PENDING;
    }

    /** Só sai de PENDING uma vez. */
    public void resolve(LinkRequestStatus outcome) {
        if (!isPending()) throw new IllegalStateException("Solicitação já respondida");
        this.status = outcome;
        this.respondedAt = Instant.now();
    }

    public Long getId() { return id; }
    public Long getPersonalId() { return personalId; }
    public Long getProfessionalId() { return personalId; }
    public Long getStudentUserId() { return studentUserId; }
    public LinkKind getKind() { return kind; }
    public LinkRequestStatus getStatus() { return status; }
    public Instant getCreatedAt() { return createdAt; }
    public Instant getRespondedAt() { return respondedAt; }
}

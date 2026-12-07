package br.com.stepup.audit;

import jakarta.persistence.*;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

import java.time.Instant;

/**
 * Evento da trilha de auditoria do treino (V13). Somente inclusão: um trigger recusa UPDATE.
 * subject = titular dos dados; actor = quem agiu (o próprio aluno ou um profissional).
 * details: só metadados (nomes, campos alterados); nunca anamnese, medidas ou credenciais.
 */
@Entity
@Table(name = "training_audit_events")
public class TrainingAuditEvent {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "subject_user_id", nullable = false, updatable = false)
    private Long subjectUserId;

    @Column(name = "actor_user_id", nullable = false, updatable = false)
    private Long actorUserId;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, updatable = false, length = 30)
    private AuditAction action;

    @Column(name = "workout_id", updatable = false)
    private Long workoutId;

    @Column(name = "execution_id", updatable = false)
    private Long executionId;

    @Column(name = "link_id", updatable = false)
    private Long linkId;

    @JdbcTypeCode(SqlTypes.JSON)
    @Column(updatable = false)
    private String details;

    @Column(name = "occurred_at", nullable = false, updatable = false)
    private Instant occurredAt;

    protected TrainingAuditEvent() {
    }

    TrainingAuditEvent(Long subjectUserId, Long actorUserId, AuditAction action, Long workoutId, Long executionId,
                       Long linkId, String details) {
        this.subjectUserId = subjectUserId;
        this.actorUserId = actorUserId;
        this.action = action;
        this.workoutId = workoutId;
        this.executionId = executionId;
        this.linkId = linkId;
        this.details = details;
        this.occurredAt = Instant.now();
    }

    public Long getId() { return id; }
    public Long getSubjectUserId() { return subjectUserId; }
    public Long getActorUserId() { return actorUserId; }
    public AuditAction getAction() { return action; }
    public Long getWorkoutId() { return workoutId; }
    public Long getExecutionId() { return executionId; }
    public Long getLinkId() { return linkId; }
    public String getDetails() { return details; }
    public Instant getOccurredAt() { return occurredAt; }
}

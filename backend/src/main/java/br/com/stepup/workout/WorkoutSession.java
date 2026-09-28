package br.com.stepup.workout;

import jakarta.persistence.*;

import java.time.Instant;
import java.util.UUID;

/**
 * Uma conclusão de treino registrada pelo aluno. Não guarda o aluno: ele vem de workout.student.
 * Nunca é apagada por cascata (FK ON DELETE RESTRICT, V5).
 *
 * Só leitura pelo JPA: a gravação é feita por {@link WorkoutSessionRepository#insertIfAbsent},
 * um INSERT ... ON CONFLICT que torna a conclusão idempotente pela chave {@code requestId} (V7).
 */
@Entity
@Table(name = "workout_sessions")
public class WorkoutSession {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "workout_id", nullable = false, updatable = false)
    private Workout workout;

    /** Hora do banco no registro; o cliente não informa. */
    @Column(name = "completed_at", nullable = false, updatable = false)
    private Instant completedAt;

    /** Chave de idempotência enviada pelo cliente (header Idempotency-Key). Única por treino. */
    @Column(name = "request_id", nullable = false, updatable = false)
    private UUID requestId;

    /** Exigido pelo JPA. */
    protected WorkoutSession() {
    }

    public Long getId() { return id; }
    public Workout getWorkout() { return workout; }
    public Instant getCompletedAt() { return completedAt; }
    public UUID getRequestId() { return requestId; }
}

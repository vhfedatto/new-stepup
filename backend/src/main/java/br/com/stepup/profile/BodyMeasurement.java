package br.com.stepup.profile;

import jakarta.persistence.*;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;

/**
 * Uma observação (peso e/ou altura) num momento. Gravada por {@link BodyMeasurementRepository#insertIfAbsent}
 * (idempotente pela chave do cliente).
 *
 * v1.1.1: a observação pode ser CORRIGIDA (mesmo id e mesma data; valores mudam) ou DESCARTADA (fica no
 * histórico, mas sai do valor atual e dos gráficos). Cada mudança gera uma {@link BodyMeasurementRevision}.
 * Data da observação, titular, autor original e chave de idempotência nunca mudam.
 */
@Entity
@Table(name = "body_measurements")
public class BodyMeasurement {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "user_id", nullable = false, updatable = false)
    private Long userId;

    @Column(name = "measured_at", nullable = false, updatable = false)
    private Instant measuredAt;

    @Column(name = "weight_kg", precision = 5, scale = 2)
    private BigDecimal weightKg;

    @Column(name = "height_cm", precision = 5, scale = 1)
    private BigDecimal heightCm;

    @Column(name = "recorded_by", nullable = false, updatable = false)
    private Long recordedBy;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 10, updatable = false)
    private MeasurementSource source;

    @Column(name = "request_id", nullable = false, updatable = false)
    private UUID requestId;

    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    /** Última correção de valor (null = nunca corrigida). */
    @Column(name = "revised_at")
    private Instant revisedAt;

    @Column(name = "revised_by")
    private Long revisedBy;

    @Column(name = "revision_count", nullable = false)
    private int revisionCount;

    @Column(name = "discarded_at")
    private Instant discardedAt;

    @Column(name = "discarded_by")
    private Long discardedBy;

    /** Exigido pelo JPA. */
    protected BodyMeasurement() {
    }

    /** Novos valores (os dois juntos: null = ausente). Quem chama valida e registra a auditoria. */
    void correct(BigDecimal weightKg, BigDecimal heightCm, Long byUserId, Instant at) {
        this.weightKg = weightKg;
        this.heightCm = heightCm;
        this.revisedAt = at;
        this.revisedBy = byUserId;
        this.revisionCount++;
    }

    void discard(Long byUserId, Instant at) {
        this.discardedAt = at;
        this.discardedBy = byUserId;
    }

    public boolean isDiscarded() { return discardedAt != null; }

    public Long getId() { return id; }
    public Long getUserId() { return userId; }
    public Instant getMeasuredAt() { return measuredAt; }
    public BigDecimal getWeightKg() { return weightKg; }
    public BigDecimal getHeightCm() { return heightCm; }
    public Long getRecordedBy() { return recordedBy; }
    public MeasurementSource getSource() { return source; }
    public UUID getRequestId() { return requestId; }
    public Instant getCreatedAt() { return createdAt; }
    public Instant getRevisedAt() { return revisedAt; }
    public Long getRevisedBy() { return revisedBy; }
    public int getRevisionCount() { return revisionCount; }
    public Instant getDiscardedAt() { return discardedAt; }
    public Long getDiscardedBy() { return discardedBy; }
}

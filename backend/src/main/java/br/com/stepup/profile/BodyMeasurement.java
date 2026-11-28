package br.com.stepup.profile;

import jakarta.persistence.*;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;

/**
 * Uma medição (peso e/ou altura) num momento. Somente inclusão: correção = novo registro.
 * Gravada por {@link BodyMeasurementRepository#insertIfAbsent} (idempotente pela chave do cliente).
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

    @Column(name = "weight_kg", precision = 5, scale = 2, updatable = false)
    private BigDecimal weightKg;

    @Column(name = "height_cm", precision = 5, scale = 1, updatable = false)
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

    /** Exigido pelo JPA. */
    protected BodyMeasurement() {
    }

    public Long getId() { return id; }
    public Long getUserId() { return userId; }
    public Instant getMeasuredAt() { return measuredAt; }
    public BigDecimal getWeightKg() { return weightKg; }
    public BigDecimal getHeightCm() { return heightCm; }
    public Long getRecordedBy() { return recordedBy; }
    public MeasurementSource getSource() { return source; }
    public UUID getRequestId() { return requestId; }
    public Instant getCreatedAt() { return createdAt; }
}

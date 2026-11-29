package br.com.stepup.profile;

import jakarta.persistence.*;

import java.math.BigDecimal;
import java.time.Instant;

/** Auditoria (somente inclusão) de cada correção ou descarte de uma {@link BodyMeasurement} (V11). */
@Entity
@Table(name = "body_measurement_revisions")
public class BodyMeasurementRevision {

    public enum Action { CORRECTED, DISCARDED }

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "measurement_id", nullable = false, updatable = false)
    private Long measurementId;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 10, updatable = false)
    private Action action;

    @Column(name = "previous_weight_kg", precision = 5, scale = 2, updatable = false)
    private BigDecimal previousWeightKg;

    @Column(name = "previous_height_cm", precision = 5, scale = 1, updatable = false)
    private BigDecimal previousHeightCm;

    @Column(name = "new_weight_kg", precision = 5, scale = 2, updatable = false)
    private BigDecimal newWeightKg;

    @Column(name = "new_height_cm", precision = 5, scale = 1, updatable = false)
    private BigDecimal newHeightCm;

    @Column(name = "revised_by", nullable = false, updatable = false)
    private Long revisedBy;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 10, updatable = false)
    private MeasurementSource source;

    @Column(name = "revised_at", nullable = false, updatable = false)
    private Instant revisedAt;

    /** Exigido pelo JPA. */
    protected BodyMeasurementRevision() {
    }

    BodyMeasurementRevision(BodyMeasurement before, Action action, BigDecimal newWeightKg, BigDecimal newHeightCm,
                            Long revisedBy, MeasurementSource source, Instant revisedAt) {
        this.measurementId = before.getId();
        this.action = action;
        this.previousWeightKg = before.getWeightKg();
        this.previousHeightCm = before.getHeightCm();
        this.newWeightKg = newWeightKg;
        this.newHeightCm = newHeightCm;
        this.revisedBy = revisedBy;
        this.source = source;
        this.revisedAt = revisedAt;
    }

    public Long getId() { return id; }
    public Long getMeasurementId() { return measurementId; }
    public Action getAction() { return action; }
    public BigDecimal getPreviousWeightKg() { return previousWeightKg; }
    public BigDecimal getPreviousHeightCm() { return previousHeightCm; }
    public BigDecimal getNewWeightKg() { return newWeightKg; }
    public BigDecimal getNewHeightCm() { return newHeightCm; }
    public Long getRevisedBy() { return revisedBy; }
    public MeasurementSource getSource() { return source; }
    public Instant getRevisedAt() { return revisedAt; }
}

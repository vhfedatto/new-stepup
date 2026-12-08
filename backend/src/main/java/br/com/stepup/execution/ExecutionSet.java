package br.com.stepup.execution;

import br.com.stepup.workout.LoadUnit;
import jakarta.persistence.*;

import java.math.BigDecimal;
import java.time.Instant;

/**
 * v0.1.2 — uma série registrada (V13). planned = prescrição da época (null além das séries prescritas).
 * Carga: loadType null = não informada; NONE = sem carga adicional; WEIGHT = valor + unidade originais.
 */
@Entity
@Table(name = "execution_sets")
public class ExecutionSet {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "execution_exercise_id", nullable = false, updatable = false)
    private ExecutionExercise exercise;

    @Column(name = "set_number", nullable = false, updatable = false)
    private int setNumber;

    @Column(name = "planned_reps", updatable = false)
    private Integer plannedReps;

    @Column(name = "performed_reps", nullable = false)
    private int performedReps;

    @Enumerated(EnumType.STRING)
    @Column(name = "load_type", length = 10)
    private LoadType loadType;

    @Column(name = "load_value", precision = 6, scale = 2)
    private BigDecimal loadValue;

    @Enumerated(EnumType.STRING)
    @Column(name = "load_unit", length = 2)
    private LoadUnit loadUnit;

    @Column(precision = 3, scale = 1)
    private BigDecimal rpe;

    private Integer rir;

    /** V14 — tempo cronometrado pelo player (s); null = não cronometrada. Não faz parte de {@link SetValues}. */
    @Column(name = "duration_seconds")
    private Integer durationSeconds;

    @Column(name = "recorded_at", nullable = false, updatable = false)
    private Instant recordedAt;

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    protected ExecutionSet() {
    }

    ExecutionSet(ExecutionExercise exercise, int setNumber, Integer plannedReps, SetValues values) {
        this.exercise = exercise;
        this.setNumber = setNumber;
        this.plannedReps = plannedReps;
        this.recordedAt = Instant.now();
        apply(values);
    }

    void apply(SetValues v) {
        this.performedReps = v.reps();
        this.loadType = v.loadType();
        this.loadValue = v.loadValue();
        this.loadUnit = v.loadUnit();
        this.rpe = v.rpe();
        this.rir = v.rir();
        this.updatedAt = Instant.now();
    }

    /**
     * V14 — grava a duração medida. null mantém o valor anterior: reenviar a série sem duração (correção de reps ou
     * carga, contrato anterior) não apaga um tempo já cronometrado.
     */
    void recordDuration(Integer seconds) {
        if (seconds != null) this.durationSeconds = seconds;
    }

    public SetValues values() {
        return new SetValues(performedReps, loadType, loadValue, loadUnit, rpe, rir);
    }

    /** Carga em kg para os cálculos; null quando não há carga externa registrada. */
    public Double loadKg() {
        return loadType == LoadType.WEIGHT ? loadUnit.toKg(loadValue) : null;
    }

    public Long getId() { return id; }
    public ExecutionExercise getExercise() { return exercise; }
    public int getSetNumber() { return setNumber; }
    public Integer getPlannedReps() { return plannedReps; }
    public int getPerformedReps() { return performedReps; }
    public LoadType getLoadType() { return loadType; }
    public BigDecimal getLoadValue() { return loadValue; }
    public LoadUnit getLoadUnit() { return loadUnit; }
    public BigDecimal getRpe() { return rpe; }
    public Integer getRir() { return rir; }
    public Integer getDurationSeconds() { return durationSeconds; }
    public Instant getRecordedAt() { return recordedAt; }
    public Instant getUpdatedAt() { return updatedAt; }
}

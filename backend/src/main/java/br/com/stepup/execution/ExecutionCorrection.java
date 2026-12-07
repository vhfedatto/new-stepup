package br.com.stepup.execution;

import jakarta.persistence.*;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

import java.time.Instant;

/**
 * v0.1.2 — correção de um registro de execução CONCLUÍDA (V13). Somente inclusão (trigger recusa UPDATE):
 * guarda valor anterior, valor novo, autor, data e motivo. setNumber null = correção da observação.
 */
@Entity
@Table(name = "execution_corrections")
public class ExecutionCorrection {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "execution_id", nullable = false, updatable = false)
    private Long executionId;

    @Column(name = "execution_exercise_id", nullable = false, updatable = false)
    private Long executionExerciseId;

    @Column(name = "set_number", updatable = false)
    private Integer setNumber;

    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "previous_value", nullable = false, updatable = false)
    private String previousValue;

    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "new_value", nullable = false, updatable = false)
    private String newValue;

    @Column(nullable = false, updatable = false, length = 300)
    private String reason;

    @Column(name = "corrected_by", nullable = false, updatable = false)
    private Long correctedBy;

    @Column(name = "corrected_at", nullable = false, updatable = false)
    private Instant correctedAt;

    protected ExecutionCorrection() {
    }

    ExecutionCorrection(Long executionId, Long executionExerciseId, Integer setNumber, String previousValue, String newValue,
                        String reason, Long correctedBy) {
        this.executionId = executionId;
        this.executionExerciseId = executionExerciseId;
        this.setNumber = setNumber;
        this.previousValue = previousValue;
        this.newValue = newValue;
        this.reason = reason;
        this.correctedBy = correctedBy;
        this.correctedAt = Instant.now();
    }

    public Long getId() { return id; }
    public Long getExecutionId() { return executionId; }
    public Long getExecutionExerciseId() { return executionExerciseId; }
    public Integer getSetNumber() { return setNumber; }
    public String getPreviousValue() { return previousValue; }
    public String getNewValue() { return newValue; }
    public String getReason() { return reason; }
    public Long getCorrectedBy() { return correctedBy; }
    public Instant getCorrectedAt() { return correctedAt; }
}

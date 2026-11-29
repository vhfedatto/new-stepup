package br.com.stepup.anamnesis;

import jakarta.persistence.*;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

import java.time.Instant;

/**
 * Uma conclusão da anamnese (V12). Imutável: o banco recusa UPDATE (trigger); corrigir = nova revisão.
 * Guarda o número da versão do esquema das respostas, para leitura futura de revisões antigas.
 */
@Entity
@Table(name = "anamnesis_revisions")
public class AnamnesisRevision {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "anamnesis_id", nullable = false, updatable = false)
    private Long anamnesisId;

    @Column(name = "revision_number", nullable = false, updatable = false)
    private int revisionNumber;

    @Column(name = "schema_version", nullable = false, updatable = false)
    private int schemaVersion;

    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "answers", nullable = false, updatable = false)
    private String answers;

    @Column(name = "submitted_by", nullable = false, updatable = false)
    private Long submittedBy;

    @Column(name = "submitted_at", nullable = false, updatable = false)
    private Instant submittedAt;

    /** Exigido pelo JPA. */
    protected AnamnesisRevision() {
    }

    AnamnesisRevision(Long anamnesisId, int revisionNumber, String answers, Long submittedBy, Instant submittedAt) {
        this.anamnesisId = anamnesisId;
        this.revisionNumber = revisionNumber;
        this.schemaVersion = AnamnesisAnswers.SCHEMA_VERSION;
        this.answers = answers;
        this.submittedBy = submittedBy;
        this.submittedAt = submittedAt;
    }

    public Long getId() { return id; }
    public Long getAnamnesisId() { return anamnesisId; }
    public int getRevisionNumber() { return revisionNumber; }
    public int getSchemaVersion() { return schemaVersion; }
    public String getAnswers() { return answers; }
    public Long getSubmittedBy() { return submittedBy; }
    public Instant getSubmittedAt() { return submittedAt; }
}

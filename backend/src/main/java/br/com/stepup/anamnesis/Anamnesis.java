package br.com.stepup.anamnesis;

import jakarta.persistence.*;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

import java.time.Instant;

/**
 * Anamnese do aluno TITULAR (V12). Uma por conta (uk_anamneses_user).
 *  - draft: rascunho privado do aluno (JSON do esquema {@link AnamnesisAnswers}); nunca vai para profissionais.
 *  - revisões concluídas ficam em {@link AnamnesisRevision} (somente inclusão); currentRevisionId = a vigente.
 *  - version: concorrência otimista explícita — toda escrita confere o expectedVersion do cliente e incrementa.
 * Escritas sempre passam pelo lock da linha ({@link AnamnesisRepository#lockOfUser}).
 */
@Entity
@Table(name = "anamneses")
public class Anamnesis {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "user_id", nullable = false, updatable = false)
    private Long userId;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 12)
    private AnamnesisStatus status;

    @Column(name = "schema_version", nullable = false)
    private int schemaVersion;

    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "draft")
    private String draft;

    @Column(name = "draft_step", length = 12)
    private String draftStep;

    @Column(name = "draft_updated_at")
    private Instant draftUpdatedAt;

    @Column(name = "draft_updated_by")
    private Long draftUpdatedBy;

    @Column(name = "current_revision_id")
    private Long currentRevisionId;

    @Column(name = "revision_count", nullable = false)
    private int revisionCount;

    @Column(name = "first_completed_at")
    private Instant firstCompletedAt;

    @Column(nullable = false)
    private long version;

    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    /** Exigido pelo JPA. Linhas novas nascem por {@link AnamnesisRepository#insertIfAbsent}. */
    protected Anamnesis() {
    }

    void saveDraft(String json, AnamnesisStep step, Long byUserId, Instant at) {
        this.draft = json;
        this.draftStep = step == null ? null : step.code();
        this.draftUpdatedAt = at;
        this.draftUpdatedBy = byUserId;
        this.schemaVersion = AnamnesisAnswers.SCHEMA_VERSION;
        touch(at);
    }

    void clearDraft(Instant at) {
        this.draft = null;
        this.draftStep = null;
        this.draftUpdatedAt = null;
        this.draftUpdatedBy = null;
        touch(at);
    }

    /** Nova revisão concluída passa a ser a vigente; o rascunho é consumido. */
    void completed(AnamnesisRevision revision, Instant at) {
        this.currentRevisionId = revision.getId();
        this.revisionCount = revision.getRevisionNumber();
        this.status = revisionCount > 1 ? AnamnesisStatus.UPDATED : AnamnesisStatus.COMPLETED;
        if (firstCompletedAt == null) firstCompletedAt = at;
        clearDraft(at);
    }

    private void touch(Instant at) {
        this.updatedAt = at;
        this.version++;
    }

    public boolean hasDraft() { return draft != null; }

    public Long getId() { return id; }
    public Long getUserId() { return userId; }
    public AnamnesisStatus getStatus() { return status; }
    public int getSchemaVersion() { return schemaVersion; }
    public String getDraft() { return draft; }
    public String getDraftStep() { return draftStep; }
    public Instant getDraftUpdatedAt() { return draftUpdatedAt; }
    public Long getDraftUpdatedBy() { return draftUpdatedBy; }
    public Long getCurrentRevisionId() { return currentRevisionId; }
    public int getRevisionCount() { return revisionCount; }
    public Instant getFirstCompletedAt() { return firstCompletedAt; }
    public long getVersion() { return version; }
    public Instant getCreatedAt() { return createdAt; }
    public Instant getUpdatedAt() { return updatedAt; }
}

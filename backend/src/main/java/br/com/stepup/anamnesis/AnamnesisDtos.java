package br.com.stepup.anamnesis;

import br.com.stepup.anamnesis.AnamnesisAnswers.Activity;
import br.com.stepup.anamnesis.AnamnesisAnswers.General;
import br.com.stepup.anamnesis.AnamnesisAnswers.Health;
import br.com.stepup.anamnesis.AnamnesisAnswers.Nutrition;
import br.com.stepup.anamnesis.AnamnesisAnswers.Section;
import jakarta.validation.Valid;
import jakarta.validation.constraints.AssertTrue;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.PositiveOrZero;
import jakarta.validation.constraints.Size;

import java.time.Instant;
import java.util.Set;

/** Contratos da anamnese (v0.1.1). Ver backend/docs/CONTRATO-API.md. */
public final class AnamnesisDtos {

    private AnamnesisDtos() {
    }

    // ------------------------------------------------------------ escrita (titular)

    /** Salvar rascunho: substitui o rascunho inteiro. expectedVersion = version da última leitura/escrita. */
    public record DraftRequest(
            @NotNull(message = "Informe a versão que você está editando") @PositiveOrZero Long expectedVersion,
            @Size(max = 12) String step,
            @NotNull(message = "Envie as respostas") @Valid AnamnesisAnswers answers) {
    }

    /** Concluir/atualizar: grava uma NOVA revisão com estas respostas. acknowledged = ciente de que não é avaliação médica. */
    public record SubmitRequest(
            @NotNull(message = "Informe a versão que você está editando") @PositiveOrZero Long expectedVersion,
            @NotNull(message = "Envie as respostas") @Valid AnamnesisAnswers answers,
            @NotNull(message = "Confirme a declaração para concluir")
            @AssertTrue(message = "Confirme a declaração para concluir") Boolean acknowledged) {
    }

    // ------------------------------------------------------------ leitura (titular)

    /**
     * Estado da anamnese do titular. version = null quando não iniciada. draft = edições ainda não concluídas
     * (só o titular vê). current = revisão vigente (o que profissionais autorizados enxergam, filtrado).
     */
    public record State(AnamnesisStatus status, Long version, int schemaVersion, Draft draft, Current current,
                        int revisionCount, Instant firstCompletedAt, Instant createdAt, Instant updatedAt) {

        static State notStarted() {
            return new State(AnamnesisStatus.NOT_STARTED, null, AnamnesisAnswers.SCHEMA_VERSION, null, null, 0, null, null, null);
        }
    }

    public record Draft(String step, Instant updatedAt, AnamnesisAnswers answers) {
    }

    public record Current(int revisionNumber, Instant submittedAt, String submittedByName, AnamnesisAnswers answers) {
    }

    public record RevisionSummary(int revisionNumber, Instant submittedAt, String submittedByName, Set<Section> changedSections) {
    }

    public record RevisionDetail(int revisionNumber, Instant submittedAt, String submittedByName, int schemaVersion,
                                 Set<Section> changedSections, AnamnesisAnswers answers) {
    }

    // ------------------------------------------------------------ leitura (profissional autorizado)

    /**
     * O que um profissional vê, sempre da revisão VIGENTE (nunca o rascunho) e só nos escopos concedidos.
     * Sem nenhum escopo: só "scopes" (tudo false) — nem o status é revelado. Seções fora do escopo vêm null.
     */
    public record SharedAnamnesis(AnamnesisScopes scopes, AnamnesisStatus status, Integer revisionNumber,
                                  Instant submittedAt, Instant firstCompletedAt,
                                  General general, Activity activity, Health health, Nutrition nutrition, SharedGoals goals) {

        static SharedAnamnesis nothing(AnamnesisScopes scopes) {
            return new SharedAnamnesis(scopes, null, null, null, null, null, null, null, null, null);
        }
    }

    /** Objetivos filtrados: de treino com "activity", de alimentação com "nutrition", gerais com qualquer escopo. */
    public record SharedGoals(String trainingGoals, String nutritionGoals, String challenges, String expectations, String notes) {
    }
}

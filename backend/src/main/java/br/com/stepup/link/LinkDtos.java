package br.com.stepup.link;

import br.com.stepup.anamnesis.AnamnesisScopes;
import br.com.stepup.student.LinkOrigin;
import br.com.stepup.student.TrainingScopes;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.time.Instant;

/** DTOs da vinculação. Divulgação mínima: só nome e @username (nunca e-mail) do outro lado. */
public final class LinkDtos {

    private LinkDtos() {
    }

    public record Party(String name, String username) {
    }

    public record CreateLinkRequest(
            @NotBlank(message = "Informe o @username do aluno")
            @Size(max = 31, message = "Username deve ter no máximo 30 caracteres")
            String username) {
    }

    /** Visão do personal (enviadas). */
    public record SentRequest(Long id, Party student, LinkRequestStatus status, Instant createdAt, Instant respondedAt) {
    }

    /** Visão do aluno (recebidas, pendentes). */
    public record ReceivedRequest(Long id, Party personal, Instant createdAt) {
    }

    /**
     * Vínculo do aluno com um personal, com as permissões que ele concedeu.
     * v0.1.1: + anamnesis (escopos da anamnese; campo novo, compatível).
     */
    public record LinkView(Long id, Party personal, LinkOrigin origin, Instant since,
                           boolean canViewMeasurements, boolean canEditMeasurements,
                           Instant permissionsUpdatedAt, String permissionsUpdatedByName,
                           AnamnesisScopes anamnesis, TrainingScopes training, boolean anamnesisHistory) {
    }

    /** v0.1.1 — anamnesis é opcional: ausente = escopos da anamnese inalterados (clientes antigos continuam válidos). */
    public record PermissionsRequest(
            @NotNull(message = "Informe se o personal pode visualizar a ficha") Boolean canViewMeasurements,
            @NotNull(message = "Informe se o personal pode editar a ficha") Boolean canEditMeasurements,
            @Valid ScopesRequest anamnesis,
            @Valid TrainingScopesRequest training,
            Boolean anamnesisHistory) {

        public PermissionsRequest(Boolean canViewMeasurements, Boolean canEditMeasurements, ScopesRequest anamnesis) {
            this(canViewMeasurements, canEditMeasurements, anamnesis, null, null);
        }
    }

    /** v0.1.2 — compartilhamentos de treino; bloco opcional (ausente = inalterados), mas completo quando enviado. */
    public record TrainingScopesRequest(
            @NotNull(message = "Informe o acesso aos treinos próprios") Boolean independentWorkouts,
            @NotNull(message = "Informe o acesso ao histórico de treinos") Boolean history,
            @NotNull(message = "Informe o acesso às métricas de evolução") Boolean metrics) {

        public TrainingScopes toScopes() {
            return new TrainingScopes(independentWorkouts, history, metrics);
        }
    }

    /** Escopos da anamnese (todos obrigatórios quando o bloco é enviado: nada fica implícito). */
    public record ScopesRequest(
            @NotNull(message = "Informe o acesso à atividade física") Boolean activity,
            @NotNull(message = "Informe o acesso à saúde e limitações") Boolean health,
            @NotNull(message = "Informe o acesso aos hábitos alimentares") Boolean nutrition) {

        public AnamnesisScopes toScopes() {
            return new AnamnesisScopes(activity, health, nutrition);
        }
    }
}

package br.com.stepup.link;

import br.com.stepup.anamnesis.AnamnesisScopes;
import br.com.stepup.student.LinkOrigin;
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
                           AnamnesisScopes anamnesis) {
    }

    /** v0.1.1 — anamnesis é opcional: ausente = escopos da anamnese inalterados (clientes antigos continuam válidos). */
    public record PermissionsRequest(
            @NotNull(message = "Informe se o personal pode visualizar a ficha") Boolean canViewMeasurements,
            @NotNull(message = "Informe se o personal pode editar a ficha") Boolean canEditMeasurements,
            @Valid ScopesRequest anamnesis) {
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

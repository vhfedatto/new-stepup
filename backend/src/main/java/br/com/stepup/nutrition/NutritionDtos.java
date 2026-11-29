package br.com.stepup.nutrition;

import br.com.stepup.anamnesis.AnamnesisScopes;
import br.com.stepup.anamnesis.AnamnesisStatus;
import br.com.stepup.link.LinkDtos.Party;
import br.com.stepup.link.LinkDtos.ScopesRequest;
import br.com.stepup.profile.dto.ProfileResponse;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

import java.time.Instant;

/**
 * Contratos da área de Nutrição (v0.1.1). Divulgação mínima, como na vinculação de treino: do aluno, só nome
 * e @username; do nutricionista, nome, @username e o registro AUTODECLARADO (registrationVerified é sempre
 * false: não há verificação oficial no StepUp).
 */
public final class NutritionDtos {

    private NutritionDtos() {
    }

    public record Professional(String name, String username, String councilRegistration, boolean registrationVerified) {
    }

    /** O que o aluno concedeu a este nutricionista. Tudo começa false. */
    public record Permissions(boolean canViewMeasurements, AnamnesisScopes anamnesis) {
    }

    // ------------------------------------------------------------ aluno

    public record ReceivedRequest(Long id, Professional nutritionist, Instant createdAt) {
    }

    public record StudentLinkView(Long id, Professional nutritionist, Instant since, Permissions permissions,
                                  Instant permissionsUpdatedAt, String permissionsUpdatedByName) {
    }

    /** Todos obrigatórios: o aluno decide explicitamente cada escopo. */
    public record PermissionsRequest(
            @NotNull(message = "Informe se o nutricionista pode ver suas medidas") Boolean canViewMeasurements,
            @NotNull(message = "Informe o acesso à anamnese") @Valid ScopesRequest anamnesis) {
    }

    // ------------------------------------------------------------ nutricionista

    /** anamnesisStatus só aparece quando o aluno concedeu algum escopo da anamnese (null caso contrário). */
    public record ClientView(Long id, Party student, Instant since, Permissions permissions, AnamnesisStatus anamnesisStatus) {
    }

    /** profile (ficha atual) só com a permissão de ver medidas; null caso contrário. */
    public record ClientDetail(ClientView client, ProfileResponse profile) {
    }

    public record ProfileView(Long userId, String name, String username, String councilRegistration,
                              boolean registrationVerified, String about, Instant updatedAt) {
    }

    /** Nome e @username mudam em PUT /account; aqui só a identificação profissional. Vazio = remover. */
    public record ProfileUpdate(
            @Size(max = 30, message = "Use no máximo 30 caracteres")
            @Pattern(regexp = "^[\\p{L}0-9 ./-]*$", message = "Use letras, números, espaço, ponto, barra ou hífen")
            String councilRegistration,
            @Size(max = 280, message = "Use no máximo 280 caracteres")
            String about) {
    }
}

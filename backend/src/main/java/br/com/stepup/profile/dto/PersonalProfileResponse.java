package br.com.stepup.profile.dto;

/** Visão do personal: permissões do vínculo + ficha só quando o aluno autorizou a visualização. */
public record PersonalProfileResponse(
        boolean canViewMeasurements,
        boolean canEditMeasurements,
        ProfileResponse profile
) {
}

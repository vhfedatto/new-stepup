package br.com.stepup.execution.dto;

import jakarta.validation.Valid;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

/**
 * v0.1.2 — correção de uma execução CONCLUÍDA. Com setNumber + set: corrige a série; sem setNumber: corrige a
 * observação do exercício (note). O motivo é obrigatório e fica na auditoria junto com o valor anterior.
 */
public record CorrectionRequest(
        @NotNull(message = "Informe o exercício") @Min(value = 1, message = "Exercício inválido") Integer position,
        @Min(value = 1, message = "Série inválida") Integer setNumber,
        @Valid SetRequest set,
        @Size(max = 300, message = "Observação deve ter no máximo 300 caracteres") String note,
        @NotBlank(message = "Informe o motivo da correção")
        @Size(min = 3, max = 300, message = "O motivo deve ter entre 3 e 300 caracteres") String reason
) {
}

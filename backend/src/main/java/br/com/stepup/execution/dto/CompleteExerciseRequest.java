package br.com.stepup.execution.dto;

import jakarta.validation.constraints.Size;

/** v0.1.2 — POST .../exercises/{position}/complete: conclui com as séries já salvas. */
public record CompleteExerciseRequest(
        @Size(max = 300, message = "Observação deve ter no máximo 300 caracteres")
        String note
) {
}

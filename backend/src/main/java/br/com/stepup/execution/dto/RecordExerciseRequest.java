package br.com.stepup.execution.dto;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.util.List;

/**
 * Registro de um exercício: repetições feitas em CADA série (o tamanho da lista = séries feitas).
 * Ex.: prescrito 3 × 12 e feito igual → [12, 12, 12]; feito 12, 10, 8 → [12, 10, 8].
 */
public record RecordExerciseRequest(
        @NotEmpty(message = "Informe as repetições de pelo menos uma série")
        @Size(max = 50, message = "No máximo 50 séries")
        List<@NotNull(message = "Repetições da série são obrigatórias")
             @Min(value = 1, message = "Cada série precisa de pelo menos 1 repetição")
             @Max(value = 500, message = "No máximo 500 repetições por série") Integer> reps,

        @Size(max = 300, message = "Observação deve ter no máximo 300 caracteres")
        String note
) {
}

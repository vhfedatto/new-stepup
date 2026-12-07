package br.com.stepup.execution.dto;

import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.util.List;

/**
 * Registro de um exercício inteiro (marca como feito).
 *  - Contrato original: reps = repetições de CADA série (tamanho = séries feitas). Ex.: [12, 10, 8].
 *    Cargas já salvas nas séries existentes são preservadas.
 *  - v0.1.2: sets = séries completas (repetições, carga, RPE, RIR). Quando enviado, tem prioridade sobre reps.
 * Um dos dois é obrigatório.
 */
public record RecordExerciseRequest(
        @Size(max = 50, message = "No máximo 50 séries")
        List<@NotNull(message = "Repetições da série são obrigatórias")
             @Min(value = 1, message = "Cada série precisa de pelo menos 1 repetição")
             @Max(value = 500, message = "No máximo 500 repetições por série") Integer> reps,

        @Size(max = 50, message = "No máximo 50 séries")
        List<@NotNull(message = "Série não pode ser nula") @Valid SetRequest> sets,

        @Size(max = 300, message = "Observação deve ter no máximo 300 caracteres")
        String note
) {
    public RecordExerciseRequest(List<Integer> reps, String note) {
        this(reps, null, note);
    }
}

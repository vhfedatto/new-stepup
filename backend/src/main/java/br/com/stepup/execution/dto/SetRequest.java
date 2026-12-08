package br.com.stepup.execution.dto;

import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.math.BigDecimal;

/**
 * v0.1.2 — uma série. Só reps é obrigatório. Carga:
 *  - nada informado → carga NÃO INFORMADA (nunca vira zero);
 *  - loadType "NONE" → sem carga adicional (peso corporal);
 *  - load + unit (kg|lb) → carga registrada (loadType "WEIGHT" pode ser omitido).
 * RPE (1–10, passos de 0,5) e RIR (0–10) são opcionais.
 */
public record SetRequest(
        @NotNull(message = "Informe as repetições da série")
        @Min(value = 1, message = "Cada série precisa de pelo menos 1 repetição")
        @Max(value = 500, message = "No máximo 500 repetições por série")
        Integer reps,

        @Size(max = 10, message = "Tipo de carga inválido")
        String loadType,

        @DecimalMin(value = "0", inclusive = false, message = "A carga precisa ser maior que zero")
        @Digits(integer = 4, fraction = 2, message = "Carga: até 4 dígitos e 2 casas decimais")
        BigDecimal load,

        @Size(max = 2, message = "Unidade de carga deve ser kg ou lb")
        String unit,

        @DecimalMin(value = "1", message = "RPE vai de 1 a 10")
        @DecimalMax(value = "10", message = "RPE vai de 1 a 10")
        BigDecimal rpe,

        @Min(value = 0, message = "RIR vai de 0 a 10")
        @Max(value = 10, message = "RIR vai de 0 a 10")
        Integer rir,

        /*
         * V14 (opcional) — tempo cronometrado da série pelo player, em segundos. Só é gravado ao salvar UMA série
         * (PUT .../sets/{n}); ausente = não cronometrada (ou mantém o valor já medido).
         */
        @Min(value = 1, message = "A duração da série precisa ser de pelo menos 1 segundo")
        @Max(value = 21600, message = "A duração da série vai até 6 horas")
        Integer durationSeconds
) {
    /** Contrato anterior à V14 (sem duração). */
    public SetRequest(Integer reps, String loadType, BigDecimal load, String unit, BigDecimal rpe, Integer rir) {
        this(reps, loadType, load, unit, rpe, rir, null);
    }
}

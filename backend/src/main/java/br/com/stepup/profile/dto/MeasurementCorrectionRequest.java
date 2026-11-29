package br.com.stepup.profile.dto;

import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Digits;

import java.math.BigDecimal;

/**
 * v1.1.1 — correção de uma observação existente (PUT .../measurements/{id}). Substitui os DOIS valores
 * (null = ausente; pelo menos um). A data da observação não muda: corrigir não é registrar de novo.
 */
public record MeasurementCorrectionRequest(
        @DecimalMin(value = "20", message = "Peso deve ser no mínimo 20 kg")
        @DecimalMax(value = "400", message = "Peso deve ser no máximo 400 kg")
        @Digits(integer = 3, fraction = 2, message = "Peso aceita até 2 casas decimais")
        BigDecimal weightKg,

        @DecimalMin(value = "50", message = "Altura deve ser no mínimo 50 cm")
        @DecimalMax(value = "260", message = "Altura deve ser no máximo 260 cm")
        @Digits(integer = 3, fraction = 1, message = "Altura aceita 1 casa decimal")
        BigDecimal heightCm
) {
}

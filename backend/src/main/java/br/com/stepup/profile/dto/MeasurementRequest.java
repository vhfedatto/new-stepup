package br.com.stepup.profile.dto;

import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.PastOrPresent;

import java.math.BigDecimal;
import java.time.Instant;

/** Nova medição: peso e/ou altura (pelo menos um). measuredAt opcional (padrão: agora). */
public record MeasurementRequest(
        @DecimalMin(value = "20", message = "Peso deve ser no mínimo 20 kg")
        @DecimalMax(value = "400", message = "Peso deve ser no máximo 400 kg")
        @Digits(integer = 3, fraction = 2, message = "Peso aceita até 2 casas decimais")
        BigDecimal weightKg,

        @DecimalMin(value = "50", message = "Altura deve ser no mínimo 50 cm")
        @DecimalMax(value = "260", message = "Altura deve ser no máximo 260 cm")
        @Digits(integer = 3, fraction = 1, message = "Altura aceita 1 casa decimal")
        BigDecimal heightCm,

        @PastOrPresent(message = "Data da medição não pode estar no futuro")
        Instant measuredAt
) {
}

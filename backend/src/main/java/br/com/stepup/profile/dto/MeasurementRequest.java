package br.com.stepup.profile.dto;

import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.PastOrPresent;
import jakarta.validation.constraints.Size;

import java.math.BigDecimal;
import java.time.Instant;

/**
 * Nova observação: peso e/ou altura (pelo menos um). measuredAt opcional (padrão: agora).
 *
 * v1.1.1 — "mesmo dia": se já existe observação VÁLIDA do mesmo tipo no mesmo dia (no fuso {@code timeZone},
 * padrão America/Sao_Paulo), a API responde 409 SAME_DAY_MEASUREMENT com as observações existentes, para o
 * cliente oferecer "corrigir a existente". Uma segunda observação legítima no mesmo dia (ex.: duas pesagens)
 * é gravada com {@code allowSameDay = true}, enviado só quando o usuário escolhe isso.
 */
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
        Instant measuredAt,

        Boolean allowSameDay,

        @Size(max = 64, message = "Fuso horário inválido")
        String timeZone
) {
    /** Registro interno (cadastro do aluno pelo personal): sem verificação de mesmo dia. */
    public MeasurementRequest(BigDecimal weightKg, BigDecimal heightCm, Instant measuredAt) {
        this(weightKg, heightCm, measuredAt, true, null);
    }

    public boolean sameDayConfirmed() {
        return Boolean.TRUE.equals(allowSameDay);
    }
}

package br.com.stepup.profile.dto;

import br.com.stepup.profile.TrainingGoal;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;

/** Ficha + medidas atuais (mais recente de cada; null quando não há registro — nada é inventado). */
public record ProfileResponse(
        Long userId,
        String name,
        String username,
        LocalDate birthDate,
        TrainingGoal goal,
        Instant updatedAt,
        String updatedByName,
        Current current
) {
    public record Current(BigDecimal weightKg, Instant weightMeasuredAt, BigDecimal heightCm, Instant heightMeasuredAt) {
    }
}

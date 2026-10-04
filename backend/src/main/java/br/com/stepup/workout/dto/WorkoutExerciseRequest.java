package br.com.stepup.workout.dto;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;

/** Um item do treino. Limites superiores só evitam erro de digitação; o banco exige > 0 e >= 0. */
public record WorkoutExerciseRequest(

        @NotNull(message = "Exercício é obrigatório")
        Long exerciseId,

        @NotNull(message = "Séries é obrigatório")
        @Min(value = 1, message = "Séries deve ser pelo menos 1")
        @Max(value = 50, message = "Séries deve ser no máximo 50")
        Integer sets,

        @NotNull(message = "Repetições é obrigatório")
        @Min(value = 1, message = "Repetições deve ser pelo menos 1")
        @Max(value = 500, message = "Repetições deve ser no máximo 500")
        Integer repetitions,

        @Min(value = 0, message = "Descanso não pode ser negativo")
        @Max(value = 3600, message = "Descanso deve ser no máximo 3600 segundos")
        Integer restSeconds
) {
}

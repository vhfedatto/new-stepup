package br.com.stepup.workout.dto;

import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.math.BigDecimal;

/**
 * Um item do treino. Limites superiores só evitam erro de digitação; o banco exige > 0 e >= 0.
 * v0.1.2 (campos opcionais, compatíveis): carga planejada + unidade (kg|lb, juntas) e observação.
 */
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
        Integer restSeconds,

        @DecimalMin(value = "0", inclusive = false, message = "A carga precisa ser maior que zero")
        @Digits(integer = 4, fraction = 2, message = "Carga: até 4 dígitos e 2 casas decimais")
        BigDecimal load,

        @Size(max = 2, message = "Unidade de carga deve ser kg ou lb")
        String loadUnit,

        @Size(max = 300, message = "Observação deve ter no máximo 300 caracteres")
        String notes
) {
    /** Construtor dos clientes/testes anteriores à v0.1.2 (sem carga e sem observação). */
    public WorkoutExerciseRequest(Long exerciseId, Integer sets, Integer repetitions, Integer restSeconds) {
        this(exerciseId, sets, repetitions, restSeconds, null, null, null);
    }
}

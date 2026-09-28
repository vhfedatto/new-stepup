package br.com.stepup.exercise.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

/** Corpo de POST /exercises e PUT /exercises/{id}. */
public record ExerciseRequest(

        @NotBlank(message = "Nome é obrigatório")
        @Size(max = 120, message = "Nome deve ter no máximo 120 caracteres")
        String name,

        @Size(max = 60, message = "Grupo muscular deve ter no máximo 60 caracteres")
        String muscleGroup,

        @Size(max = 1000, message = "Descrição deve ter no máximo 1000 caracteres")
        String description
) {
}

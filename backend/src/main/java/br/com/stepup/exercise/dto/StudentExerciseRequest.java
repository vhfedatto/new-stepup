package br.com.stepup.exercise.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

/** v0.1.2 — corpo de POST/PUT /me/exercises (exercício próprio do aluno). */
public record StudentExerciseRequest(
        @NotBlank(message = "Nome é obrigatório")
        @Size(max = 120, message = "Nome deve ter no máximo 120 caracteres")
        String name,

        @Size(max = 60, message = "Grupo muscular deve ter no máximo 60 caracteres")
        String muscleGroup,

        @Size(max = 60, message = "Equipamento deve ter no máximo 60 caracteres")
        String equipment,

        @Size(max = 1000, message = "Descrição deve ter no máximo 1000 caracteres")
        String description
) {
}

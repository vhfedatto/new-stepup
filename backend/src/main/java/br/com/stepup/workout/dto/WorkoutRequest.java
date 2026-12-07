package br.com.stepup.workout.dto;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.util.List;

/**
 * Corpo de POST /workouts (personal). A ordem do array define a posição (1, 2, 3...).
 * studentId e exerciseId são conferidos contra o personal logado antes de salvar.
 */
public record WorkoutRequest(

        @NotNull(message = "Aluno é obrigatório")
        Long studentId,

        @NotBlank(message = "Nome é obrigatório")
        @Size(max = 120, message = "Nome deve ter no máximo 120 caracteres")
        String name,

        @NotEmpty(message = "Informe pelo menos um exercício")
        @Size(max = 50, message = "Treino pode ter no máximo 50 exercícios")
        List<@NotNull(message = "Item do treino não pode ser nulo") @Valid WorkoutExerciseRequest> exercises,

        @Size(max = 1000, message = "Descrição deve ter no máximo 1000 caracteres")
        String description
) {
    public WorkoutRequest(Long studentId, String name, List<WorkoutExerciseRequest> exercises) {
        this(studentId, name, exercises, null);
    }
}

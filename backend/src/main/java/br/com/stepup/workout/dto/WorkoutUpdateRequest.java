package br.com.stepup.workout.dto;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.util.List;

/**
 * Corpo de PUT /workouts/{id} (personal) e PUT /me/workouts/{id} (aluno, treino próprio). Sem studentId:
 * o vínculo de um treino não muda na edição. A ordem do array define a posição (1, 2, 3...).
 * v0.1.2: description opcional (ausente = remove a descrição; os clientes antigos não a enviavam nem exibiam).
 */
public record WorkoutUpdateRequest(
        @NotBlank(message = "Nome é obrigatório")
        @Size(max = 120, message = "Nome deve ter no máximo 120 caracteres")
        String name,

        @NotEmpty(message = "Informe pelo menos um exercício")
        @Size(max = 50, message = "Treino pode ter no máximo 50 exercícios")
        List<@NotNull(message = "Item do treino não pode ser nulo") @Valid WorkoutExerciseRequest> exercises,

        @Size(max = 1000, message = "Descrição deve ter no máximo 1000 caracteres")
        String description
) {
    public WorkoutUpdateRequest(String name, List<WorkoutExerciseRequest> exercises) {
        this(name, exercises, null);
    }
}

package br.com.stepup.workout.dto;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.util.List;

/**
 * Corpo de PUT /workouts/{id}. Mesmas regras de POST /workouts, mas SEM studentId:
 * o aluno de um treino não muda na edição. A ordem do array define a posição (1, 2, 3...).
 *
 * Treino com conclusão registrada aceita só a troca de nome; os itens precisam vir idênticos aos atuais
 * (ver WorkoutService#update).
 */
public record WorkoutUpdateRequest(
        @NotBlank(message = "Nome é obrigatório")
        @Size(max = 120, message = "Nome deve ter no máximo 120 caracteres")
        String name,

        @NotEmpty(message = "Informe pelo menos um exercício")
        @Size(max = 50, message = "Treino pode ter no máximo 50 exercícios")
        List<@NotNull(message = "Item do treino não pode ser nulo") @Valid WorkoutExerciseRequest> exercises
) {
}

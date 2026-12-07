package br.com.stepup.workout.dto;

import jakarta.validation.constraints.Size;

/** v0.1.2 — POST /me/workouts/{id}/duplicate. Sem nome = "<nome> (cópia)". */
public record DuplicateWorkoutRequest(
        @Size(max = 120, message = "Nome deve ter no máximo 120 caracteres")
        String name
) {
}

package br.com.stepup.exercise.dto;

import br.com.stepup.exercise.Exercise;

import java.time.Instant;

public record ExerciseResponse(
        Long id,
        String name,
        String muscleGroup,
        String description,
        Instant createdAt
) {
    public static ExerciseResponse from(Exercise e) {
        return new ExerciseResponse(e.getId(), e.getName(), e.getMuscleGroup(), e.getDescription(), e.getCreatedAt());
    }
}

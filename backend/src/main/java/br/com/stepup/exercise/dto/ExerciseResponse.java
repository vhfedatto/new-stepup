package br.com.stepup.exercise.dto;

import br.com.stepup.exercise.Exercise;
import br.com.stepup.exercise.ExerciseSource;

import java.time.Instant;

/** v0.1.2: + source, equipment e active (campos novos, compatíveis). */
public record ExerciseResponse(
        Long id,
        String name,
        String muscleGroup,
        String description,
        Instant createdAt,
        ExerciseSource source,
        String equipment,
        boolean active
) {
    public static ExerciseResponse from(Exercise e) {
        return new ExerciseResponse(e.getId(), e.getName(), e.getMuscleGroup(), e.getDescription(), e.getCreatedAt(),
                e.source(), e.getEquipment(), e.isActive());
    }
}

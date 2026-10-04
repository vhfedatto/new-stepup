package br.com.stepup.workout.dto;

import br.com.stepup.workout.WorkoutSession;

import java.time.Instant;

public record WorkoutSessionResponse(
        Long id,
        Long workoutId,
        Instant completedAt
) {
    public static WorkoutSessionResponse from(WorkoutSession s) {
        return new WorkoutSessionResponse(s.getId(), s.getWorkout().getId(), s.getCompletedAt());
    }
}

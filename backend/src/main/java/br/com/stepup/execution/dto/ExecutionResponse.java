package br.com.stepup.execution.dto;

import br.com.stepup.execution.ExecutionExercise;
import br.com.stepup.execution.ExecutionStatus;
import br.com.stepup.execution.WorkoutExecution;

import java.time.Instant;
import java.util.Arrays;
import java.util.List;

/** Execução com a prescrição copiada e o que foi feito em cada exercício. */
public record ExecutionResponse(
        Long id,
        Long workoutId,
        ExecutionStatus status,
        Instant startedAt,
        Instant completedAt,
        Long sessionId,
        int doneCount,
        int total,
        List<Item> exercises
) {
    public static ExecutionResponse from(WorkoutExecution e) {
        List<Item> items = e.getExercises().stream().map(Item::from).toList();
        int done = (int) items.stream().filter(Item::done).count();
        return new ExecutionResponse(e.getId(), e.getWorkout().getId(), e.getStatus(), e.getStartedAt(),
                e.getCompletedAt(), e.getSessionId(), done, items.size(), items);
    }

    public record Item(
            int position,
            Long exerciseId,
            String name,
            String muscleGroup,
            int prescribedSets,
            int prescribedReps,
            Integer prescribedRest,
            boolean done,
            List<Integer> performedReps,
            String note,
            Instant completedAt
    ) {
        public static Item from(ExecutionExercise x) {
            Integer[] reps = x.getPerformedReps();
            return new Item(x.getPosition(), x.getExerciseId(), x.getExerciseName(), x.getMuscleGroup(),
                    x.getPrescribedSets(), x.getPrescribedReps(), x.getPrescribedRest(), x.isDone(),
                    reps == null ? null : Arrays.asList(reps), x.getNote(), x.getCompletedAt());
        }
    }
}

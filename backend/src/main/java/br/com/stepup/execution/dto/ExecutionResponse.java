package br.com.stepup.execution.dto;

import br.com.stepup.execution.ExecutionExercise;
import br.com.stepup.execution.ExecutionSet;
import br.com.stepup.execution.ExecutionStatus;
import br.com.stepup.execution.LoadType;
import br.com.stepup.execution.WorkoutExecution;
import br.com.stepup.workout.LoadUnit;
import br.com.stepup.workout.WorkoutOrigin;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.Arrays;
import java.util.List;

/**
 * Execução com a prescrição copiada e o que foi feito em cada exercício.
 * v0.1.2 (campos novos, compatíveis): snapshot do treino (workoutName, origin), cancelledAt, updatedAt,
 * skippedCount e, por exercício, skipped, prescrição completa e as séries (sets).
 */
public record ExecutionResponse(
        Long id,
        Long workoutId,
        ExecutionStatus status,
        Instant startedAt,
        Instant completedAt,
        Long sessionId,
        int doneCount,
        int total,
        List<Item> exercises,
        String workoutName,
        WorkoutOrigin origin,
        Instant cancelledAt,
        Instant updatedAt,
        int skippedCount,
        boolean snapshotBackfilled
) {
    public static ExecutionResponse from(WorkoutExecution e) {
        List<Item> items = e.getExercises().stream().map(Item::from).toList();
        int done = (int) items.stream().filter(Item::done).count();
        int skipped = (int) items.stream().filter(Item::skipped).count();
        return new ExecutionResponse(e.getId(), e.getWorkout().getId(), e.getStatus(), e.getStartedAt(),
                e.getCompletedAt(), e.getSessionId(), done, items.size(), items, e.getWorkoutName(), e.getWorkoutOrigin(),
                e.getCancelledAt(), e.getUpdatedAt(), skipped, e.isSnapshotBackfilled());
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
            Instant completedAt,
            boolean skipped,
            String equipment,
            BigDecimal prescribedLoad,
            LoadUnit prescribedLoadUnit,
            String prescribedNotes,
            List<SetView> sets
    ) {
        public static Item from(ExecutionExercise x) {
            Integer[] reps = x.getPerformedReps();
            return new Item(x.getPosition(), x.getExerciseId(), x.getExerciseName(), x.getMuscleGroup(),
                    x.getPrescribedSets(), x.getPrescribedReps(), x.getPrescribedRest(), x.isDone(),
                    reps == null ? null : Arrays.asList(reps), x.getNote(), x.getCompletedAt(), x.isSkipped(),
                    x.getEquipment(), x.getPrescribedLoadValue(), x.getPrescribedLoadUnit(), x.getPrescribedNotes(),
                    x.getSets().stream().map(SetView::from).toList());
        }
    }

    /**
     * loadType null = carga não informada; loadKg só para carga registrada (normalizada para os cálculos).
     * V14: durationSeconds = tempo cronometrado pelo player (null = não cronometrada). Campo novo, no fim.
     */
    public record SetView(int setNumber, Integer plannedReps, int reps, LoadType loadType, BigDecimal load, LoadUnit unit,
                          Double loadKg, BigDecimal rpe, Integer rir, Integer durationSeconds) {
        public static SetView from(ExecutionSet s) {
            return new SetView(s.getSetNumber(), s.getPlannedReps(), s.getPerformedReps(), s.getLoadType(), s.getLoadValue(),
                    s.getLoadUnit(), s.loadKg(), s.getRpe(), s.getRir(), s.getDurationSeconds());
        }
    }
}

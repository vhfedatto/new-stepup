package br.com.stepup.workout.dto;

import br.com.stepup.workout.Workout;
import br.com.stepup.workout.WorkoutExercise;

import java.time.Instant;
import java.util.List;

/** Detalhe do treino, com os exercícios na ordem de execução. */
public record WorkoutResponse(
        Long id,
        String name,
        boolean active,
        Long studentId,
        String studentName,
        Instant createdAt,
        List<Item> exercises
) {
    public static WorkoutResponse from(Workout w) {
        return new WorkoutResponse(
                w.getId(), w.getName(), w.isActive(),
                w.getStudent().getId(), w.getStudent().getUser().getName(),
                w.getCreatedAt(),
                w.getExercises().stream().map(Item::from).toList()
        );
    }

    public record Item(
            int position,
            Long exerciseId,
            String name,
            String muscleGroup,
            int sets,
            int repetitions,
            Integer restSeconds
    ) {
        static Item from(WorkoutExercise we) {
            return new Item(
                    we.getPosition(), we.getExercise().getId(), we.getExercise().getName(),
                    we.getExercise().getMuscleGroup(), we.getSets(), we.getRepetitions(), we.getRestSeconds()
            );
        }
    }
}

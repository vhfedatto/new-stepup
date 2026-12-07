package br.com.stepup.workout.dto;

import br.com.stepup.exercise.ExerciseSource;
import br.com.stepup.workout.LoadUnit;
import br.com.stepup.workout.Workout;
import br.com.stepup.workout.WorkoutExercise;
import br.com.stepup.workout.WorkoutOrigin;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;

/**
 * Detalhe do treino, com os exercícios na ordem de execução.
 * v0.1.2 (campos novos, compatíveis): origin, description, authorName, copiedFromWorkoutId, updatedAt e, na visão
 * do aluno, access (o que ele pode fazer). studentId/studentName são null nos treinos independentes.
 */
public record WorkoutResponse(
        Long id,
        String name,
        boolean active,
        Long studentId,
        String studentName,
        Instant createdAt,
        List<Item> exercises,
        WorkoutOrigin origin,
        String description,
        String authorName,
        Long copiedFromWorkoutId,
        Instant updatedAt,
        Access access
) {
    public static WorkoutResponse from(Workout w) {
        return from(w, null);
    }

    public static WorkoutResponse from(Workout w, Access access) {
        return new WorkoutResponse(
                w.getId(), w.getName(), w.isActive(),
                w.getStudent() == null ? null : w.getStudent().getId(),
                w.getStudent() == null ? null : w.getStudent().getUser().getName(),
                w.getCreatedAt(),
                w.getExercises().stream().map(Item::from).toList(),
                w.getOrigin(), w.getDescription(), w.getAuthor() == null ? null : w.getAuthor().getName(),
                w.getCopiedFromWorkoutId(), w.getUpdatedAt(), access
        );
    }

    /**
     * Visão do aluno. editable: treino próprio (independente). executable: ativo e, se prescrito, de vínculo ativo.
     * linkActive: false = prescrito de um vínculo encerrado (só leitura; pode ser duplicado).
     */
    public record Access(boolean editable, boolean executable, boolean linkActive) {
    }

    public record Item(
            int position,
            Long exerciseId,
            String name,
            String muscleGroup,
            int sets,
            int repetitions,
            Integer restSeconds,
            BigDecimal load,
            LoadUnit loadUnit,
            String notes,
            String equipment,
            ExerciseSource source,
            boolean exerciseActive
    ) {
        static Item from(WorkoutExercise we) {
            return new Item(
                    we.getPosition(), we.getExercise().getId(), we.getExercise().getName(),
                    we.getExercise().getMuscleGroup(), we.getSets(), we.getRepetitions(), we.getRestSeconds(),
                    we.getLoadValue(), we.getLoadUnit(), we.getNotes(), we.getExercise().getEquipment(),
                    we.getExercise().source(), we.getExercise().isActive()
            );
        }
    }
}

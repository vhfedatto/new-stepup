package br.com.stepup.workout.dto;

import br.com.stepup.workout.Workout;

import java.time.Instant;

/**
 * Item das listagens (sem os exercícios, para não carregar tudo).
 * completionCount / lastCompletedAt: acompanhamento básico (STEP-21); lastCompletedAt é null se nunca concluído.
 * inProgress (v0.1.9): execução iniciada e ainda não finalizada (null se não houver). Campo aditivo.
 */
public record WorkoutSummaryResponse(
        Long id,
        String name,
        boolean active,
        Long studentId,
        String studentName,
        Instant createdAt,
        long completionCount,
        Instant lastCompletedAt,
        InProgress inProgress
) {
    /** Resumo da execução em andamento: quando começou e quantos exercícios já foram registrados. */
    public record InProgress(Instant startedAt, int doneCount, int total) {
    }

    public static WorkoutSummaryResponse from(Workout w, long completionCount, Instant lastCompletedAt, InProgress inProgress) {
        return new WorkoutSummaryResponse(
                w.getId(), w.getName(), w.isActive(),
                w.getStudent().getId(), w.getStudent().getUser().getName(), w.getCreatedAt(),
                completionCount, lastCompletedAt, inProgress
        );
    }
}

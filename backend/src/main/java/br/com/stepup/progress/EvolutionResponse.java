package br.com.stepup.progress;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;

/**
 * Evolução (aluno ou personal). Tudo vem de registros reais; o que não existe vem vazio/null.
 *  - frequência e sessões: workout_sessions (inclui conclusões antigas, sem detalhe);
 *  - exercícios: só execuções com registro por exercício (v0.1.8);
 *  - medidas: body_measurements, apenas para o titular ou personal com permissão de visualização.
 */
public record EvolutionResponse(
        String range,
        Instant from,
        Instant to,
        String timeZone,
        Summary summary,
        List<WeekCount> weekly,
        List<MonthCount> monthly,
        List<RecentSession> recentSessions,
        List<ExerciseProgress> exercises,
        String measurementsAccess,
        Measurements measurements
) {
    public record Summary(int completedSessions, int totalCompletedSessions, int detailedSessions,
                          int exercisesPerformed, Instant lastCompletedAt) {
    }

    /** weekStart = segunda-feira da semana, no fuso informado. */
    public record WeekCount(LocalDate weekStart, int count) {
    }

    /** month = "AAAA-MM", no fuso informado. */
    public record MonthCount(String month, int count) {
    }

    public record RecentSession(Long sessionId, Long workoutId, String workoutName, Instant completedAt,
                                boolean detailed, int exercisesDone, int exercisesTotal) {
    }

    /** Pontos em ordem cronológica: séries e repetições efetivamente feitas em cada sessão detalhada. */
    public record ExerciseProgress(Long exerciseId, String name, String muscleGroup, List<Point> points) {
    }

    public record Point(Instant completedAt, int sets, int totalReps, List<Integer> reps, int prescribedSets, int prescribedReps) {
    }

    public record Measurements(BigDecimal currentWeightKg, Instant weightMeasuredAt, BigDecimal currentHeightCm,
                               Instant heightMeasuredAt, List<WeightPoint> weight) {
    }

    public record WeightPoint(Instant measuredAt, BigDecimal weightKg) {
    }
}

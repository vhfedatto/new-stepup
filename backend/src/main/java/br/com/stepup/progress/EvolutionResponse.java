package br.com.stepup.progress;

import br.com.stepup.execution.LoadType;
import br.com.stepup.workout.LoadUnit;
import br.com.stepup.workout.WorkoutOrigin;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;

/**
 * Evolução (aluno ou personal). Tudo vem de registros reais; o que não existe vem vazio/null.
 *  - frequência e sessões: workout_sessions (inclui conclusões antigas, sem detalhe);
 *  - exercícios: só execuções com registro por exercício (v0.1.8), com séries e cargas (v0.1.2);
 *  - medidas: body_measurements, apenas para o titular ou personal com permissão de visualização.
 * v0.1.2 (campos novos, compatíveis): trainingScope, métricas de séries/volume e evolução de carga.
 * Volume = Σ carga(kg) × reps das séries com carga REGISTRADA; null quando não há nenhuma (desconhecido ≠ zero).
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
        Measurements measurements,
        String trainingScope
) {
    public record Summary(int completedSessions, int totalCompletedSessions, int detailedSessions,
                          int exercisesPerformed, Instant lastCompletedAt,
                          int trainingDays, int totalSets, int totalReps, int weightedSets, Double volumeKg) {
    }

    /** weekStart = segunda-feira da semana, no fuso informado. volumeKg null = nenhuma série com carga na semana. */
    public record WeekCount(LocalDate weekStart, int count, int sets, Double volumeKg) {
    }

    /** month = "AAAA-MM", no fuso informado. */
    public record MonthCount(String month, int count, int sets, Double volumeKg) {
    }

    public record RecentSession(Long sessionId, Long workoutId, String workoutName, Instant completedAt,
                                boolean detailed, int exercisesDone, int exercisesTotal, Long executionId, WorkoutOrigin origin) {
    }

    /**
     * Pontos em ordem cronológica: séries e repetições efetivamente feitas em cada sessão detalhada.
     * maxLoad = maior carga registrada no período (valor e unidade originais + kg), null se nunca houve carga.
     */
    public record ExerciseProgress(Long exerciseId, String name, String muscleGroup, List<Point> points, MaxLoad maxLoad) {
    }

    public record Point(Instant completedAt, int sets, int totalReps, List<Integer> reps, int prescribedSets, int prescribedReps,
                        Long executionId, List<SetPoint> setDetails, Double maxLoadKg, Double volumeKg) {
    }

    public record SetPoint(int setNumber, int reps, LoadType loadType, BigDecimal load, LoadUnit unit) {
    }

    public record MaxLoad(BigDecimal load, LoadUnit unit, double loadKg, int reps, Instant completedAt) {
    }

    public record Measurements(BigDecimal currentWeightKg, Instant weightMeasuredAt, BigDecimal currentHeightCm,
                               Instant heightMeasuredAt, List<WeightPoint> weight) {
    }

    public record WeightPoint(Instant measuredAt, BigDecimal weightKg) {
    }
}

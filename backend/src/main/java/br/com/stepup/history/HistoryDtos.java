package br.com.stepup.history;

import br.com.stepup.execution.dto.ExecutionResponse;
import br.com.stepup.progress.TrainingMath;
import br.com.stepup.workout.WorkoutOrigin;

import java.time.Instant;
import java.util.List;
import java.util.Map;

/** v0.1.2 — histórico de treinos (aluno e profissional autorizado). */
public final class HistoryDtos {

    private HistoryDtos() {
    }

    /**
     * scope: OWNER (o próprio aluno), ALL_SHARED (personal com o histórico compartilhado) ou OWN_PRESCRIPTIONS
     * (personal sem compartilhamento: só o que ele prescreveu).
     */
    public record HistoryPage(List<HistoryItem> items, int page, int size, long totalItems, int totalPages, String scope,
                              Filters filters) {
    }

    /**
     * Uma conclusão. executionId null = conclusão antiga sem registro por exercício (detailed = false).
     * authorName só para quem pode saber: o aluno vê o nome do personal; um personal vê o próprio nome, e os treinos
     * de OUTROS profissionais aparecem como otherProfessional = true, sem nome.
     */
    public record HistoryItem(Long sessionId, Long executionId, Long workoutId, String workoutName, WorkoutOrigin origin,
                              String authorName, boolean otherProfessional, Instant completedAt, boolean detailed,
                              Integer exercisesDone, Integer exercisesSkipped, Integer exercisesTotal, Integer sets,
                              Integer reps, Double volumeKg) {
    }

    public record Filters(List<Option> exercises, List<Option> workouts) {
    }

    public record Option(Long id, String name) {
    }

    public record ExecutionDetail(ExecutionResponse execution, String authorName, boolean otherProfessional,
                                  TrainingMath.Totals totals, List<CorrectionView> corrections) {
    }

    public record CorrectionView(Long id, int position, String exerciseName, Integer setNumber, Map<String, Object> previous,
                                 Map<String, Object> next, String reason, String correctedByName, Instant correctedAt) {
    }
}

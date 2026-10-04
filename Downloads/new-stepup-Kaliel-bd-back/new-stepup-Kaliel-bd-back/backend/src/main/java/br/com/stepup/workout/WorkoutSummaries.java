package br.com.stepup.workout;

import br.com.stepup.workout.dto.WorkoutSummaryResponse;
import org.springframework.stereotype.Component;

import java.util.List;
import java.util.Map;
import java.util.function.Function;
import java.util.stream.Collectors;

/** Monta os resumos de treino com as estatísticas de conclusão (uma consulta para a lista toda). */
@Component
class WorkoutSummaries {

    private final WorkoutSessionRepository sessions;

    WorkoutSummaries(WorkoutSessionRepository sessions) {
        this.sessions = sessions;
    }

    List<WorkoutSummaryResponse> of(List<Workout> workouts) {
        if (workouts.isEmpty()) {
            return List.of();
        }
        Map<Long, WorkoutSessionRepository.CompletionStats> stats = sessions
                .statsByWorkoutIds(workouts.stream().map(Workout::getId).toList())
                .stream()
                .collect(Collectors.toMap(WorkoutSessionRepository.CompletionStats::getWorkoutId, Function.identity()));
        return workouts.stream().map(w -> {
            WorkoutSessionRepository.CompletionStats s = stats.get(w.getId());
            return s == null
                    ? WorkoutSummaryResponse.from(w, 0, null)
                    : WorkoutSummaryResponse.from(w, s.getTotal(), s.getLastCompletedAt());
        }).toList();
    }
}

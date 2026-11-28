package br.com.stepup.workout;

import br.com.stepup.execution.ExecutionExercise;
import br.com.stepup.execution.ExecutionStatus;
import br.com.stepup.execution.WorkoutExecution;
import br.com.stepup.execution.WorkoutExecutionRepository;
import br.com.stepup.workout.dto.WorkoutSummaryResponse;
import org.springframework.stereotype.Component;

import java.util.List;
import java.util.Map;
import java.util.function.Function;
import java.util.stream.Collectors;

/**
 * Monta os resumos de treino com as estatísticas de conclusão e (v0.1.9) a execução em andamento.
 * Duas consultas para a lista toda, independentemente do tamanho (sem N+1).
 */
@Component
class WorkoutSummaries {

    private final WorkoutSessionRepository sessions;
    private final WorkoutExecutionRepository executions;

    WorkoutSummaries(WorkoutSessionRepository sessions, WorkoutExecutionRepository executions) {
        this.sessions = sessions;
        this.executions = executions;
    }

    List<WorkoutSummaryResponse> of(List<Workout> workouts) {
        if (workouts.isEmpty()) {
            return List.of();
        }
        List<Long> ids = workouts.stream().map(Workout::getId).toList();
        Map<Long, WorkoutSessionRepository.CompletionStats> stats = sessions.statsByWorkoutIds(ids).stream()
                .collect(Collectors.toMap(WorkoutSessionRepository.CompletionStats::getWorkoutId, Function.identity()));
        // Uma em andamento por treino (índice único parcial no banco).
        Map<Long, WorkoutSummaryResponse.InProgress> running = executions
                .findAllByWorkoutIdInAndStatus(ids, ExecutionStatus.IN_PROGRESS).stream()
                .collect(Collectors.toMap(e -> e.getWorkout().getId(), WorkoutSummaries::inProgress, (a, b) -> a));
        return workouts.stream().map(w -> {
            WorkoutSessionRepository.CompletionStats s = stats.get(w.getId());
            return WorkoutSummaryResponse.from(w, s == null ? 0 : s.getTotal(), s == null ? null : s.getLastCompletedAt(),
                    running.get(w.getId()));
        }).toList();
    }

    private static WorkoutSummaryResponse.InProgress inProgress(WorkoutExecution e) {
        int done = (int) e.getExercises().stream().filter(ExecutionExercise::isDone).count();
        return new WorkoutSummaryResponse.InProgress(e.getStartedAt(), done, e.getExercises().size());
    }
}

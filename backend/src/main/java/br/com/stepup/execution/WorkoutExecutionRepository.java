package br.com.stepup.execution;

import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Collection;
import java.util.List;
import java.util.Optional;

/** Sempre chamado depois de validar o dono do treino (e com o treino travado, nas escritas). */
public interface WorkoutExecutionRepository extends JpaRepository<WorkoutExecution, Long> {

    @EntityGraph(attributePaths = "exercises")
    Optional<WorkoutExecution> findByWorkoutIdAndStatus(Long workoutId, ExecutionStatus status);

    /** Detalhe por exercício das conclusões (dashboards). Conclusões legadas não têm execução. */
    @EntityGraph(attributePaths = "exercises")
    List<WorkoutExecution> findAllBySessionIdIn(Collection<Long> sessionIds);

    long countByWorkoutId(Long workoutId);

    /** Execuções em andamento de vários treinos (resumos das listagens, v0.1.9); o chamador já filtrou o dono. */
    @EntityGraph(attributePaths = "exercises")
    List<WorkoutExecution> findAllByWorkoutIdInAndStatus(Collection<Long> workoutIds, ExecutionStatus status);

    /** Conclusões detalhadas de um treino, mais recentes primeiro (visão do personal). */
    @EntityGraph(attributePaths = "exercises")
    List<WorkoutExecution> findAllByWorkoutIdAndStatusOrderByCompletedAtDesc(Long workoutId, ExecutionStatus status);
}

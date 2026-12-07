package br.com.stepup.workout;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.Instant;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface WorkoutSessionRepository extends JpaRepository<WorkoutSession, Long> {

    /** Usa o índice ix_workout_sessions_workout_completed. Chamar só depois de validar o dono do treino. */
    List<WorkoutSession> findAllByWorkoutIdOrderByCompletedAtDesc(Long workoutId);

    /** Regras de edição estrutural e exclusão física: treino com conclusão é histórico. */
    long countByWorkoutId(Long workoutId);

    /** Dashboards (v0.1.8): conclusões dos treinos de um conjunto de vínculos, em ordem cronológica. */
    @Query("""
            SELECT s FROM WorkoutSession s JOIN FETCH s.workout w
            WHERE w.student.id IN :studentIds
            ORDER BY s.completedAt ASC, s.id ASC
            """)
    List<WorkoutSession> findAllForStudents(@Param("studentIds") Collection<Long> studentIds);

    /** v0.1.2: todas as conclusões do TITULAR (treinos próprios e prescritos, de qualquer vínculo). */
    @Query("""
            SELECT s FROM WorkoutSession s JOIN FETCH s.workout w
            WHERE w.ownerUserId = :owner
            ORDER BY s.completedAt ASC, s.id ASC
            """)
    List<WorkoutSession> findAllForOwner(@Param("owner") Long ownerUserId);

    /** v0.1.2: conclusões sem execução (contrato original, sem snapshot da estrutura). */
    @Query("""
            SELECT COUNT(s) FROM WorkoutSession s
            WHERE s.workout.id = :workoutId
              AND NOT EXISTS (SELECT 1 FROM WorkoutExecution e WHERE e.sessionId = s.id)
            """)
    long countWithoutSnapshot(@Param("workoutId") Long workoutId);

    /**
     * Grava a conclusão só se a chave ainda não foi usada neste treino. Seguro sob concorrência:
     * duas transações com a mesma chave esperam uma pela outra na UNIQUE (workout_id, request_id)
     * e a segunda vira DO NOTHING em vez de erro. @return 1 se gravou, 0 se já existia.
     */
    @Modifying
    @Query(value = """
            INSERT INTO workout_sessions (workout_id, request_id)
            VALUES (:workoutId, :requestId)
            ON CONFLICT (workout_id, request_id) DO NOTHING
            """, nativeQuery = true)
    int insertIfAbsent(@Param("workoutId") Long workoutId, @Param("requestId") UUID requestId);

    Optional<WorkoutSession> findByWorkoutIdAndRequestId(Long workoutId, UUID requestId);

    /** Acompanhamento (STEP-21): total e última conclusão de vários treinos numa só consulta. */
    @Query("""
            SELECT s.workout.id AS workoutId, COUNT(s) AS total, MAX(s.completedAt) AS lastCompletedAt
            FROM WorkoutSession s
            WHERE s.workout.id IN :workoutIds
            GROUP BY s.workout.id
            """)
    List<CompletionStats> statsByWorkoutIds(@Param("workoutIds") Collection<Long> workoutIds);

    interface CompletionStats {
        Long getWorkoutId();
        Long getTotal();
        Instant getLastCompletedAt();
    }
}

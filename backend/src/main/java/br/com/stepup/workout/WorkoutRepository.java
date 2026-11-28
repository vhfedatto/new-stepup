package br.com.stepup.workout;

import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;

/**
 * Toda busca é escopada ao dono: personal_id para o personal, student_id para o aluno.
 * Treino de outro dono "não existe" para quem pergunta (404, não 403).
 */
public interface WorkoutRepository extends JpaRepository<Workout, Long> {

    // --- visão do personal (inclui desativados no detalhe, para consultar histórico)

    @EntityGraph(attributePaths = {"student", "student.user"})
    List<Workout> findAllByPersonalIdAndActiveTrueOrderByCreatedAtDesc(Long personalId);

    @EntityGraph(attributePaths = {"student", "student.user"})
    List<Workout> findAllByPersonalIdAndStudentIdAndActiveTrueOrderByCreatedAtDesc(Long personalId, Long studentId);

    @EntityGraph(attributePaths = {"student", "student.user", "exercises", "exercises.exercise"})
    Optional<Workout> findByIdAndPersonalId(Long id, Long personalId);

    /** Lista do personal por estado: active = true (ativos) ou false (arquivados). */
    @EntityGraph(attributePaths = {"student", "student.user"})
    List<Workout> findAllByPersonalIdAndActiveOrderByCreatedAtDesc(Long personalId, boolean active);

    @EntityGraph(attributePaths = {"student", "student.user"})
    List<Workout> findAllByPersonalIdAndStudentIdAndActiveOrderByCreatedAtDesc(Long personalId, Long studentId, boolean active);

    // --- visão do aluno (só treinos ativos)

    @EntityGraph(attributePaths = {"student", "student.user"})
    List<Workout> findAllByStudentIdAndActiveTrueOrderByCreatedAtDesc(Long studentId);

    @EntityGraph(attributePaths = {"student", "student.user", "exercises", "exercises.exercise"})
    Optional<Workout> findByIdAndStudentIdAndActiveTrue(Long id, Long studentId);
}

package br.com.stepup.student;

import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;

/** Alunos desativados são tratados como inexistentes em todas as buscas. */
public interface StudentRepository extends JpaRepository<Student, Long> {

    @EntityGraph(attributePaths = "user")
    List<Student> findAllByPersonalIdAndActiveTrueOrderByUserNameAsc(Long personalId);

    /** Busca sempre escopada ao personal: aluno de outro personal "não existe" para quem pergunta. */
    @EntityGraph(attributePaths = "user")
    Optional<Student> findByIdAndPersonalIdAndActiveTrue(Long id, Long personalId);

    /** Perfil de aluno do usuário STUDENT logado. */
    Optional<Student> findByUserIdAndActiveTrue(Long userId);
}

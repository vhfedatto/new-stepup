package br.com.stepup.student;

import org.springframework.data.jpa.repository.EntityGraph;
import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;
import java.util.Optional;

/** Alunos desativados são tratados como inexistentes em todas as buscas. */
public interface StudentRepository extends JpaRepository<Student, Long> {

    @EntityGraph(attributePaths = "user")
    List<Student> findAllByPersonalIdAndActiveTrueOrderByUserNameAsc(Long personalId);

    /** Busca sempre escopada ao personal: aluno de outro personal "não existe" para quem pergunta. */
    @EntityGraph(attributePaths = "user")
    Optional<Student> findByIdAndPersonalIdAndActiveTrue(Long id, Long personalId);

    /** Vínculos ativos do usuário STUDENT logado (um por personal). */
    @EntityGraph(attributePaths = "user")
    List<Student> findAllByUserIdAndActiveTrue(Long userId);

    /** Todos os vínculos (ativos e encerrados): histórico do próprio aluno nos dashboards. */
    List<Student> findAllByUserId(Long userId);

    Optional<Student> findByUserIdAndPersonalId(Long userId, Long personalId);

    boolean existsByUserIdAndPersonalIdAndActiveTrue(Long userId, Long personalId);

    long countByUserIdAndActiveTrueAndIdNot(Long userId, Long id);

    /** v1.1.1 — resumo do perfil do personal: alunos com vínculo ativo. */
    long countByPersonalIdAndActiveTrue(Long personalId);

    /**
     * Vínculo do personal travado para a transação: escrita do personal na ficha e mudança de permissão
     * pelo aluno passam por este lock, então uma revogação não cruza com uma escrita em andamento.
     */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT s FROM Student s WHERE s.id = :id AND s.personalId = :personalId AND s.active = true")
    Optional<Student> lockOwned(@Param("id") Long id, @Param("personalId") Long personalId);

    /** Mesmo lock, do lado do aluno (titular). */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT s FROM Student s WHERE s.id = :id AND s.user.id = :userId AND s.active = true")
    Optional<Student> lockOfUser(@Param("id") Long id, @Param("userId") Long userId);
}

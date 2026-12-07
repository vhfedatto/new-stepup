package br.com.stepup.workout;

import org.springframework.data.jpa.repository.EntityGraph;
import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.Collection;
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

    /**
     * v0.1.10: treinos ATIVOS do personal só de vínculos ativos. Aluno removido (vínculo encerrado) não vê
     * mais os treinos; eles também saem das listas e contagens do personal. Nada é alterado no banco: o
     * detalhe por id e as conclusões continuam consultáveis, e um revínculo os traz de volta.
     */
    @EntityGraph(attributePaths = {"student", "student.user"})
    List<Workout> findAllByPersonalIdAndActiveTrueAndStudentActiveTrueOrderByCreatedAtDesc(Long personalId);

    @EntityGraph(attributePaths = {"student", "student.user"})
    List<Workout> findAllByPersonalIdAndStudentIdAndActiveTrueAndStudentActiveTrueOrderByCreatedAtDesc(Long personalId, Long studentId);

    /** v1.1.1 — resumo do perfil do personal: mesma regra da lista de ativos (só de vínculos ativos). */
    long countByPersonalIdAndActiveTrueAndStudentActiveTrue(Long personalId);

    // --- visão do aluno (só treinos ativos)

    @EntityGraph(attributePaths = {"student", "student.user"})
    List<Workout> findAllByStudentIdAndActiveTrueOrderByCreatedAtDesc(Long studentId);

    @EntityGraph(attributePaths = {"student", "student.user", "exercises", "exercises.exercise"})
    Optional<Workout> findByIdAndStudentIdAndActiveTrue(Long id, Long studentId);

    // --- v0.1.8: o aluno pode ter um vínculo por personal.
    @EntityGraph(attributePaths = {"student", "student.user"})
    List<Workout> findAllByStudentIdInAndActiveTrueOrderByCreatedAtDesc(Collection<Long> studentIds);

    @EntityGraph(attributePaths = {"student", "student.user", "exercises", "exercises.exercise"})
    Optional<Workout> findByIdAndStudentIdInAndActiveTrue(Long id, Collection<Long> studentIds);

    // --- concorrência (v0.1.8). Toda operação que muda a ESTRUTURA do treino ou registra execução/conclusão
    // trava a linha do treino primeiro (SELECT ... FOR UPDATE). Assim edição × conclusão ficam serializadas:
    // quem chega depois espera o commit do outro e revalida o estado. Sem fetch join (FOR UPDATE não aceita
    // o lado opcional de um join externo); os itens são carregados depois, na mesma transação.
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT w FROM Workout w WHERE w.id = :id AND w.personalId = :personalId")
    Optional<Workout> lockOwned(@Param("id") Long id, @Param("personalId") Long personalId);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT w FROM Workout w WHERE w.id = :id AND w.student.id IN :studentIds AND w.active = true")
    Optional<Workout> lockForStudent(@Param("id") Long id, @Param("studentIds") Collection<Long> studentIds);

    // --- v0.1.2: visão do TITULAR (owner_user_id), independente de vínculos.

    /** Ativos que o aluno pode executar: próprios + prescritos de vínculos ativos. */
    @EntityGraph(attributePaths = {"student", "student.user", "author"})
    @Query("""
            SELECT w FROM Workout w LEFT JOIN w.student s
            WHERE w.ownerUserId = :owner AND w.active = true
              AND (w.origin = br.com.stepup.workout.WorkoutOrigin.INDEPENDENT OR s.active = true)
            ORDER BY w.createdAt DESC
            """)
    List<Workout> findActiveForOwner(@Param("owner") Long ownerUserId);

    /** Treinos próprios arquivados. */
    @EntityGraph(attributePaths = {"author"})
    List<Workout> findAllByOwnerUserIdAndOriginAndActiveFalseOrderByCreatedAtDesc(Long ownerUserId, WorkoutOrigin origin);

    /** Prescritos ainda ativos de vínculos ENCERRADOS: só leitura para o aluno (pode duplicar). */
    @EntityGraph(attributePaths = {"student", "student.user", "author"})
    @Query("""
            SELECT w FROM Workout w JOIN w.student s
            WHERE w.ownerUserId = :owner AND w.active = true AND s.active = false
            ORDER BY w.createdAt DESC
            """)
    List<Workout> findFormerPrescribedForOwner(@Param("owner") Long ownerUserId);

    @EntityGraph(attributePaths = {"student", "student.user", "author", "exercises", "exercises.exercise"})
    Optional<Workout> findByIdAndOwnerUserId(Long id, Long ownerUserId);

    /** Visão do personal autorizado: treinos próprios ATIVOS do aluno. */
    @EntityGraph(attributePaths = {"author"})
    List<Workout> findAllByOwnerUserIdAndOriginAndActiveTrueOrderByCreatedAtDesc(Long ownerUserId, WorkoutOrigin origin);

    List<Workout> findAllByOwnerUserIdOrderByCreatedAtAsc(Long ownerUserId);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT w FROM Workout w WHERE w.id = :id AND w.ownerUserId = :owner")
    Optional<Workout> lockOfOwner(@Param("id") Long id, @Param("owner") Long ownerUserId);
}

package br.com.stepup.exercise;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.Collection;
import java.util.List;
import java.util.Optional;

/** Buscas sempre escopadas ao dono. Exercício privado de outro usuário "não existe" para quem pergunta. */
public interface ExerciseRepository extends JpaRepository<Exercise, Long> {

    List<Exercise> findAllByPersonalIdAndActiveTrueOrderByNameAsc(Long personalId);

    Optional<Exercise> findByIdAndPersonalIdAndActiveTrue(Long id, Long personalId);

    /** Montagem de treino: carrega de uma vez os exercícios pedidos que pertencem ao personal. */
    List<Exercise> findAllByIdInAndPersonalIdAndActiveTrue(Collection<Long> ids, Long personalId);

    /**
     * Edição de treino: inclui desativados, porque um item que JÁ estava no treino pode continuar nele
     * mesmo que o exercício tenha saído da biblioteca. O service só aceita desativados que já estavam no treino.
     */
    List<Exercise> findAllByIdInAndPersonalId(Collection<Long> ids, Long personalId);

    // ---------------------------------------------------------------- v0.1.2: biblioteca do aluno

    /** Catálogo global ativo + exercícios próprios ativos do aluno. Nunca exercícios de outros usuários. */
    @Query("""
            SELECT e FROM Exercise e
            WHERE e.active = true AND (e.catalogSlug IS NOT NULL OR e.ownerUserId = :userId)
            ORDER BY e.name ASC
            """)
    List<Exercise> findVisibleToStudent(@Param("userId") Long userId);

    /** Para montar/editar treino independente: catálogo ou próprios (inclusive desativados; o service decide). */
    @Query("""
            SELECT e FROM Exercise e
            WHERE e.id IN :ids AND (e.catalogSlug IS NOT NULL OR e.ownerUserId = :userId)
            """)
    List<Exercise> findUsableByStudent(@Param("ids") Collection<Long> ids, @Param("userId") Long userId);

    Optional<Exercise> findByIdAndOwnerUserId(Long id, Long ownerUserId);

    List<Exercise> findAllByOwnerUserIdOrderByNameAsc(Long ownerUserId);

    List<Exercise> findAllByCatalogSlugIsNotNull();
}

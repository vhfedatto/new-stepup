package br.com.stepup.exercise;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Collection;
import java.util.List;
import java.util.Optional;

/** Todas as buscas são escopadas ao personal e ignoram exercícios desativados. */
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
}

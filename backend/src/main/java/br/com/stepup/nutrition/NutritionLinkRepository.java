package br.com.stepup.nutrition;

import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;
import java.util.Optional;

/** Toda busca é escopada a quem pergunta: vínculo de outro nutricionista/aluno "não existe" (404). */
public interface NutritionLinkRepository extends JpaRepository<NutritionLink, Long> {

    List<NutritionLink> findAllByNutritionistIdAndActiveTrueOrderByLinkedAtDesc(Long nutritionistId);

    Optional<NutritionLink> findByIdAndNutritionistIdAndActiveTrue(Long id, Long nutritionistId);

    List<NutritionLink> findAllByStudentUserIdAndActiveTrueOrderByLinkedAtDesc(Long studentUserId);

    Optional<NutritionLink> findByStudentUserIdAndNutritionistId(Long studentUserId, Long nutritionistId);

    boolean existsByStudentUserIdAndNutritionistIdAndActiveTrue(Long studentUserId, Long nutritionistId);

    /** Permissões e encerramento travam o vínculo (revogação não cruza com uma leitura/escrita em andamento). */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT l FROM NutritionLink l WHERE l.id = :id AND l.studentUserId = :userId AND l.active = true")
    Optional<NutritionLink> lockOfStudent(@Param("id") Long id, @Param("userId") Long userId);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT l FROM NutritionLink l WHERE l.id = :id AND l.nutritionistId = :nutritionistId AND l.active = true")
    Optional<NutritionLink> lockOfNutritionist(@Param("id") Long id, @Param("nutritionistId") Long nutritionistId);
}

package br.com.stepup.profile;

import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

/**
 * v1.1.1: o HISTÓRICO lista tudo (inclusive descartados, para auditoria); valor atual, gráficos e a
 * verificação de mesmo dia usam só observações válidas (discarded_at IS NULL).
 */
public interface BodyMeasurementRepository extends JpaRepository<BodyMeasurement, Long> {

    /** Histórico completo (válidos e descartados), mais recente primeiro. */
    List<BodyMeasurement> findAllByUserIdOrderByMeasuredAtDescIdDesc(Long userId);

    List<BodyMeasurement> findAllByUserIdAndDiscardedAtIsNullAndMeasuredAtGreaterThanEqualOrderByMeasuredAtAscIdAsc(Long userId, Instant from);

    List<BodyMeasurement> findAllByUserIdAndDiscardedAtIsNullOrderByMeasuredAtAscIdAsc(Long userId);

    /** Valor atual de cada medida = observação VÁLIDA mais recente que a contém (peso e altura são independentes). */
    Optional<BodyMeasurement> findFirstByUserIdAndDiscardedAtIsNullAndWeightKgIsNotNullOrderByMeasuredAtDescIdDesc(Long userId);

    Optional<BodyMeasurement> findFirstByUserIdAndDiscardedAtIsNullAndHeightCmIsNotNullOrderByMeasuredAtDescIdDesc(Long userId);

    /** Observações válidas num intervalo [from, to) — usado na verificação de "mesmo dia". */
    List<BodyMeasurement> findAllByUserIdAndDiscardedAtIsNullAndMeasuredAtGreaterThanEqualAndMeasuredAtLessThanOrderByMeasuredAtAscIdAsc(
            Long userId, Instant from, Instant to);

    Optional<BodyMeasurement> findByUserIdAndRequestId(Long userId, UUID requestId);

    /** Correção/descarte: trava a observação (duas correções simultâneas não se sobrescrevem às cegas). */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT m FROM BodyMeasurement m WHERE m.id = :id AND m.userId = :userId")
    Optional<BodyMeasurement> lockOfUser(@Param("id") Long id, @Param("userId") Long userId);

    /** Reenvio com a mesma chave (duplo clique, retry) não cria outra medida. @return 1 gravou, 0 já existia. */
    @Modifying
    @Query(value = """
            INSERT INTO body_measurements (user_id, measured_at, weight_kg, height_cm, recorded_by, source, request_id)
            VALUES (:userId, :measuredAt, :weightKg, :heightCm, :recordedBy, :source, :requestId)
            ON CONFLICT (user_id, request_id) DO NOTHING
            """, nativeQuery = true)
    int insertIfAbsent(@Param("userId") Long userId, @Param("measuredAt") Instant measuredAt,
                       @Param("weightKg") BigDecimal weightKg, @Param("heightCm") BigDecimal heightCm,
                       @Param("recordedBy") Long recordedBy, @Param("source") String source,
                       @Param("requestId") UUID requestId);
}

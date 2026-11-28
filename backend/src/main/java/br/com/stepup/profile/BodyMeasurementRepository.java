package br.com.stepup.profile;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface BodyMeasurementRepository extends JpaRepository<BodyMeasurement, Long> {

    List<BodyMeasurement> findAllByUserIdOrderByMeasuredAtDescIdDesc(Long userId);

    List<BodyMeasurement> findAllByUserIdAndMeasuredAtGreaterThanEqualOrderByMeasuredAtAscIdAsc(Long userId, Instant from);

    List<BodyMeasurement> findAllByUserIdOrderByMeasuredAtAscIdAsc(Long userId);

    /** Valor atual de cada medida = registro mais recente que a contém (peso e altura são independentes). */
    Optional<BodyMeasurement> findFirstByUserIdAndWeightKgIsNotNullOrderByMeasuredAtDescIdDesc(Long userId);

    Optional<BodyMeasurement> findFirstByUserIdAndHeightCmIsNotNullOrderByMeasuredAtDescIdDesc(Long userId);

    Optional<BodyMeasurement> findByUserIdAndRequestId(Long userId, UUID requestId);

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

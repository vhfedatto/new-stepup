package br.com.stepup.profile.dto;

import br.com.stepup.profile.BodyMeasurement;
import br.com.stepup.profile.MeasurementSource;

import java.math.BigDecimal;
import java.time.Instant;

/** recordedByName: quem registrou (auditoria visível ao titular). */
public record MeasurementResponse(
        Long id,
        Instant measuredAt,
        BigDecimal weightKg,
        BigDecimal heightCm,
        MeasurementSource source,
        Long recordedById,
        String recordedByName,
        Instant createdAt
) {
    public static MeasurementResponse from(BodyMeasurement m, String recordedByName) {
        return new MeasurementResponse(m.getId(), m.getMeasuredAt(), m.getWeightKg(), m.getHeightCm(),
                m.getSource(), m.getRecordedBy(), recordedByName, m.getCreatedAt());
    }
}

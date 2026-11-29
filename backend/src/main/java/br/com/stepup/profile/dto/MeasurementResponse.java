package br.com.stepup.profile.dto;

import br.com.stepup.profile.BodyMeasurement;
import br.com.stepup.profile.BodyMeasurementRevision;
import br.com.stepup.profile.MeasurementSource;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.function.Function;

/**
 * recordedByName: quem registrou (auditoria visível ao titular).
 * v1.1.1 (campos novos, compatíveis): correção (revisedAt/By, revisionCount), descarte (discarded*) e a
 * trilha completa de revisões, com valor anterior, novo valor, autor e horário.
 */
public record MeasurementResponse(
        Long id,
        Instant measuredAt,
        BigDecimal weightKg,
        BigDecimal heightCm,
        MeasurementSource source,
        Long recordedById,
        String recordedByName,
        Instant createdAt,
        Instant revisedAt,
        String revisedByName,
        int revisionCount,
        boolean discarded,
        Instant discardedAt,
        String discardedByName,
        List<Revision> revisions
) {
    public record Revision(BodyMeasurementRevision.Action action, BigDecimal previousWeightKg, BigDecimal previousHeightCm,
                           BigDecimal newWeightKg, BigDecimal newHeightCm, MeasurementSource source,
                           Long revisedById, String revisedByName, Instant revisedAt) {
    }

    /** names: id do usuário → nome (autores do registro e das revisões). */
    public static MeasurementResponse from(BodyMeasurement m, List<BodyMeasurementRevision> revisions, Function<Long, String> names) {
        return new MeasurementResponse(m.getId(), m.getMeasuredAt(), m.getWeightKg(), m.getHeightCm(),
                m.getSource(), m.getRecordedBy(), names.apply(m.getRecordedBy()), m.getCreatedAt(),
                m.getRevisedAt(), m.getRevisedBy() == null ? null : names.apply(m.getRevisedBy()), m.getRevisionCount(),
                m.isDiscarded(), m.getDiscardedAt(), m.getDiscardedBy() == null ? null : names.apply(m.getDiscardedBy()),
                revisions.stream().map(r -> new Revision(r.getAction(), r.getPreviousWeightKg(), r.getPreviousHeightCm(),
                        r.getNewWeightKg(), r.getNewHeightCm(), r.getSource(), r.getRevisedBy(), names.apply(r.getRevisedBy()),
                        r.getRevisedAt())).toList());
    }
}

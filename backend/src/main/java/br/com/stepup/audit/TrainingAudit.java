package br.com.stepup.audit;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

import java.util.Map;

/**
 * Grava eventos na trilha do treino DENTRO da transação de quem chama: se a operação falhar, o evento some
 * junto (a trilha nunca registra algo que não aconteceu).
 */
@Component
public class TrainingAudit {

    private final TrainingAuditRepository events;
    private final ObjectMapper mapper;

    public TrainingAudit(TrainingAuditRepository events, ObjectMapper mapper) {
        this.events = events;
        this.mapper = mapper;
    }

    @Transactional(propagation = Propagation.MANDATORY)
    public void record(Long subjectUserId, Long actorUserId, AuditAction action, Ref ref, Map<String, ?> details) {
        events.save(new TrainingAuditEvent(subjectUserId, actorUserId, action, ref.workoutId(), ref.executionId(),
                ref.linkId(), details == null || details.isEmpty() ? null : json(details)));
    }

    private String json(Map<String, ?> details) {
        try {
            return mapper.writeValueAsString(details);
        } catch (JsonProcessingException e) {
            throw new IllegalStateException("Falha ao serializar o evento de auditoria");
        }
    }

    /** A qual registro o evento se refere (ids sem FK: a trilha sobrevive à exclusão permitida). */
    public record Ref(Long workoutId, Long executionId, Long linkId) {
        public static Ref workout(Long id) { return new Ref(id, null, null); }
        public static Ref execution(Long workoutId, Long executionId) { return new Ref(workoutId, executionId, null); }
        public static Ref link(Long id) { return new Ref(null, null, id); }
        public static Ref none() { return new Ref(null, null, null); }
    }
}

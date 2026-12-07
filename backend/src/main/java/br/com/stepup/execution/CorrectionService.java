package br.com.stepup.execution;

import br.com.stepup.audit.AuditAction;
import br.com.stepup.audit.TrainingAudit;
import br.com.stepup.audit.TrainingAudit.Ref;
import br.com.stepup.common.exception.ConflictException;
import br.com.stepup.common.exception.FieldValidationException;
import br.com.stepup.common.exception.NotFoundException;
import br.com.stepup.execution.dto.CorrectionRequest;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.HashMap;
import java.util.Map;
import java.util.Objects;

/**
 * v0.1.2 — correção de registros de uma execução CONCLUÍDA pelo titular. Nada é sobrescrito em silêncio:
 * cada correção grava valor anterior, valor novo, autor, data e motivo (execution_corrections, somente inclusão)
 * e um evento na trilha do treino. Só o titular corrige: profissionais nunca alteram registros históricos.
 */
@Service
@Transactional
public class CorrectionService {

    private final WorkoutExecutionRepository executions;
    private final ExecutionCorrectionRepository corrections;
    private final TrainingAudit audit;
    private final ObjectMapper mapper;

    public CorrectionService(WorkoutExecutionRepository executions, ExecutionCorrectionRepository corrections,
                             TrainingAudit audit, ObjectMapper mapper) {
        this.executions = executions;
        this.corrections = corrections;
        this.audit = audit;
        this.mapper = mapper;
    }

    public void correct(Long userId, Long executionId, CorrectionRequest req) {
        WorkoutExecution execution = executions.lockOwned(executionId, userId)
                .filter(e -> e.getStatus() == ExecutionStatus.COMPLETED)
                .orElseThrow(() -> new NotFoundException("Execução", executionId));
        ExecutionExercise item = execution.exerciseAt(req.position());
        if (item == null) throw new NotFoundException("Exercício da execução", (long) req.position());
        String reason = req.reason().trim();

        Map<String, Object> previous;
        Map<String, Object> next;
        if (req.setNumber() != null) {
            if (req.set() == null) throw new FieldValidationException(Map.of("set", "Informe os valores corrigidos da série."));
            if (!item.isDone()) throw new ConflictException("Este exercício não foi registrado nesta execução.");
            ExecutionSet set = item.setAt(req.setNumber());
            if (set == null) throw new NotFoundException("Série", (long) req.setNumber());
            SetValues before = set.values();
            SetValues after = SetRequests.toValues(req.set());
            if (before.asMap().equals(after.asMap())) throw new ConflictException("Nada mudou nesta série.");
            previous = before.asMap();
            next = after.asMap();
            item.correctSet(req.setNumber(), after);
        } else {
            String note = req.note() == null || req.note().isBlank() ? null : req.note().trim();
            if (Objects.equals(note, item.getNote())) throw new ConflictException("Nada mudou na observação.");
            previous = new HashMap<>();
            previous.put("note", item.getNote());
            next = new HashMap<>();
            next.put("note", note);
            item.correctNote(note);
        }
        execution.touch();
        executions.saveAndFlush(execution);
        corrections.save(new ExecutionCorrection(execution.getId(), item.getId(), req.setNumber(), json(previous), json(next),
                reason, userId));
        Map<String, Object> details = new HashMap<>();
        details.put("position", item.getPosition());
        details.put("exerciseName", item.getExerciseName());
        if (req.setNumber() != null) details.put("setNumber", req.setNumber());
        audit.record(userId, userId, AuditAction.EXECUTION_CORRECTED, Ref.execution(execution.getWorkout().getId(), execution.getId()), details);
    }

    private String json(Map<String, Object> value) {
        try {
            return mapper.writeValueAsString(value);
        } catch (JsonProcessingException e) {
            throw new IllegalStateException("Falha ao serializar a correção");
        }
    }
}

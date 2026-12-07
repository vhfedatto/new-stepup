package br.com.stepup.exercise;

import br.com.stepup.audit.AuditAction;
import br.com.stepup.audit.TrainingAudit;
import br.com.stepup.audit.TrainingAudit.Ref;
import br.com.stepup.common.exception.NotFoundException;
import br.com.stepup.exercise.dto.ExerciseResponse;
import br.com.stepup.exercise.dto.StudentExerciseRequest;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.Map;

/**
 * v0.1.2 — biblioteca do ALUNO: catálogo global (somente leitura) + exercícios próprios.
 * Exercícios privados de personais e de outros alunos nunca aparecem. Excluir = arquivar: o exercício
 * some da biblioteca, mas continua nos treinos que o usam e no histórico (que guarda o nome da época).
 */
@Service
@Transactional
public class StudentExerciseService {

    private final ExerciseRepository repository;
    private final TrainingAudit audit;

    public StudentExerciseService(ExerciseRepository repository, TrainingAudit audit) {
        this.repository = repository;
        this.audit = audit;
    }

    @Transactional(readOnly = true)
    public List<ExerciseResponse> list(Long userId) {
        return repository.findVisibleToStudent(userId).stream().map(ExerciseResponse::from).toList();
    }

    public ExerciseResponse create(Long userId, StudentExerciseRequest req) {
        Exercise saved = repository.saveAndFlush(Exercise.custom(userId, req.name().trim(), blankToNull(req.muscleGroup()),
                blankToNull(req.equipment()), blankToNull(req.description())));
        audit.record(userId, userId, AuditAction.EXERCISE_CREATED, Ref.none(), Map.of("exerciseId", saved.getId(), "name", saved.getName()));
        return ExerciseResponse.from(saved);
    }

    /** Só exercícios próprios. Renomear não altera o histórico (snapshot do nome em cada execução). */
    public ExerciseResponse update(Long userId, Long id, StudentExerciseRequest req) {
        Exercise exercise = own(userId, id);
        String previous = exercise.getName();
        exercise.update(req.name().trim(), blankToNull(req.muscleGroup()), blankToNull(req.description()));
        exercise.updateEquipment(blankToNull(req.equipment()));
        Exercise saved = repository.saveAndFlush(exercise);
        audit.record(userId, userId, AuditAction.EXERCISE_UPDATED, Ref.none(),
                Map.of("exerciseId", saved.getId(), "name", saved.getName(), "previousName", previous));
        return ExerciseResponse.from(saved);
    }

    public void archive(Long userId, Long id) {
        Exercise exercise = own(userId, id);
        if (!exercise.isActive()) return;
        exercise.deactivate();
        audit.record(userId, userId, AuditAction.EXERCISE_ARCHIVED, Ref.none(), Map.of("exerciseId", id, "name", exercise.getName()));
    }

    /** Exercício do catálogo ou de outro usuário = 404 (não se altera o que não é seu). */
    private Exercise own(Long userId, Long id) {
        return repository.findByIdAndOwnerUserId(id, userId).orElseThrow(() -> new NotFoundException("Exercício", id));
    }

    private static String blankToNull(String value) {
        return value == null || value.isBlank() ? null : value.trim();
    }
}

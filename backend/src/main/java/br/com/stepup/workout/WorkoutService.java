package br.com.stepup.workout;

import br.com.stepup.audit.AuditAction;
import br.com.stepup.user.UserRepository;
import br.com.stepup.audit.TrainingAudit;
import br.com.stepup.audit.TrainingAudit.Ref;
import br.com.stepup.common.exception.ConflictException;
import br.com.stepup.common.exception.NotFoundException;
import br.com.stepup.exercise.Exercise;
import br.com.stepup.exercise.ExerciseRepository;
import br.com.stepup.execution.WorkoutExecutionRepository;
import br.com.stepup.student.Student;
import br.com.stepup.student.StudentRepository;
import br.com.stepup.workout.dto.WorkoutExerciseRequest;
import br.com.stepup.workout.dto.WorkoutRequest;
import br.com.stepup.workout.dto.WorkoutResponse;
import br.com.stepup.workout.dto.WorkoutSessionResponse;
import br.com.stepup.workout.dto.WorkoutSummaryResponse;
import br.com.stepup.workout.dto.WorkoutUpdateRequest;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.function.Function;
import java.util.stream.Collectors;

/**
 * Lado do PERSONAL: montar, atribuir, editar, consultar, arquivar/restaurar e excluir treinos;
 * consultar conclusões.
 *
 * Semântica (v0.1.7):
 *  - ARQUIVAR (active = false): o aluno deixa de ver/concluir; personal consulta; conclusões preservadas.
 *  - RESTAURAR: volta a ser ativo (aluno precisa estar ativo).
 *  - EXCLUIR: remoção física, permitida SÓ se o treino nunca foi concluído (sem histórico a perder).
 *  - EDITAR: nome sempre; estrutura (exercícios, ordem, séries, repetições, descanso) só sem conclusões,
 *    porque workout_sessions referencia o treino sem snapshot da estrutura.
 */
@Service
@Transactional
public class WorkoutService {

    private final WorkoutRepository workouts;
    private final WorkoutSessionRepository sessions;
    private final StudentRepository students;
    private final ExerciseRepository exercises;
    private final WorkoutSummaries summaries;
    private final WorkoutExecutionRepository executions;
    private final TrainingAudit audit;
    private final UserRepository users;

    public WorkoutService(WorkoutRepository workouts, WorkoutSessionRepository sessions,
                          StudentRepository students, ExerciseRepository exercises, WorkoutSummaries summaries,
                          WorkoutExecutionRepository executions, TrainingAudit audit, UserRepository users) {
        this.users = users;
        this.workouts = workouts;
        this.sessions = sessions;
        this.students = students;
        this.exercises = exercises;
        this.summaries = summaries;
        this.executions = executions;
        this.audit = audit;
    }

    /**
     * Treino + itens numa única transação: se qualquer aluno/exercício for inválido
     * ou alguma constraint falhar, nada é gravado.
     */
    public WorkoutResponse create(Long personalId, WorkoutRequest req) {
        // IDs do cliente só são usados depois de conferidos contra o personal logado.
        Student student = students.findByIdAndPersonalIdAndActiveTrue(req.studentId(), personalId)
                .orElseThrow(() -> new NotFoundException("Aluno", req.studentId()));

        List<Long> requestedIds = req.exercises().stream().map(WorkoutExerciseRequest::exerciseId).distinct().toList();
        Map<Long, Exercise> owned = exercises.findAllByIdInAndPersonalIdAndActiveTrue(requestedIds, personalId)
                .stream()
                .collect(Collectors.toMap(Exercise::getId, Function.identity()));

        List<LoadUnit> units = WorkoutItems.units(req.exercises());
        Workout workout = new Workout(personalId, student, req.name().trim());
        workout.showAuthor(users.getReferenceById(personalId));
        workout.describe(WorkoutItems.blankToNull(req.description()));
        for (WorkoutExerciseRequest item : req.exercises()) {
            if (!owned.containsKey(item.exerciseId())) {
                throw new NotFoundException("Exercício", item.exerciseId());
            }
        }
        addItems(workout, req.exercises(), units, owned);
        Workout saved = workouts.save(workout);
        workouts.flush();
        audit.record(saved.getOwnerUserId(), personalId, AuditAction.WORKOUT_CREATED, Ref.workout(saved.getId()),
                Map.of("name", saved.getName(), "exercises", saved.getExercises().size()));
        return WorkoutResponse.from(saved);
    }

    @Transactional(readOnly = true)
    public List<WorkoutSummaryResponse> list(Long personalId, Long studentId) {
        return list(personalId, studentId, true);
    }

    /**
     * active = true: ativos (padrão, contrato original), só de alunos com vínculo ativo; false: arquivados
     * (inclui os de alunos removidos, para consulta do histórico; restaurar esses responde 409).
     */
    @Transactional(readOnly = true)
    public List<WorkoutSummaryResponse> list(Long personalId, Long studentId, boolean active) {
        if (active) {
            return summaries.of(studentId == null
                    ? workouts.findAllByPersonalIdAndActiveTrueAndStudentActiveTrueOrderByCreatedAtDesc(personalId)
                    : workouts.findAllByPersonalIdAndStudentIdAndActiveTrueAndStudentActiveTrueOrderByCreatedAtDesc(personalId, studentId));
        }
        List<Workout> result = (studentId == null)
                ? workouts.findAllByPersonalIdAndActiveOrderByCreatedAtDesc(personalId, active)
                : workouts.findAllByPersonalIdAndStudentIdAndActiveOrderByCreatedAtDesc(personalId, studentId, active);
        return summaries.of(result);
    }

    /**
     * GET /students/{id}/workouts (contrato do plano). Diferente do filtro ?studentId=, aqui o aluno
     * é o recurso da URL: inexistente, desativado ou de outro personal = 404.
     */
    @Transactional(readOnly = true)
    public List<WorkoutSummaryResponse> listByStudent(Long personalId, Long studentId) {
        students.findByIdAndPersonalIdAndActiveTrue(studentId, personalId)
                .orElseThrow(() -> new NotFoundException("Aluno", studentId));
        return list(personalId, studentId);
    }

    /** Inclui treinos desativados: o personal continua consultando o histórico. */
    @Transactional(readOnly = true)
    public WorkoutResponse findById(Long personalId, Long id) {
        return WorkoutResponse.from(getOwned(personalId, id));
    }

    /**
     * DELETE /workouts/{id} — contrato original mantido por compatibilidade: é o mesmo que ARQUIVAR
     * (exclusão lógica; o aluno deixa de ver e de concluir; conclusões ficam preservadas).
     */
    public void delete(Long personalId, Long id) {
        archive(personalId, id);
    }

    /** Idempotente: arquivar um treino já arquivado não muda nada. Trava o treino (serializa com execução/conclusão). */
    public void archive(Long personalId, Long id) {
        Workout workout = locked(personalId, id);
        if (!workout.isActive()) return;
        workout.deactivate();
        audit.record(workout.getOwnerUserId(), personalId, AuditAction.WORKOUT_ARCHIVED, Ref.workout(workout.getId()),
                Map.of("name", workout.getName()));
    }

    /** O aluno precisa estar ativo: treino de aluno desativado não volta a ficar disponível. */
    public WorkoutResponse restore(Long personalId, Long id) {
        Workout workout = locked(personalId, id);
        if (!workout.getStudent().isActive()) {
            throw new ConflictException("O aluno deste treino está desativado; reative o aluno antes de restaurar o treino.");
        }
        if (!workout.isActive()) {
            workout.restore();
            audit.record(workout.getOwnerUserId(), personalId, AuditAction.WORKOUT_RESTORED, Ref.workout(workout.getId()),
                    Map.of("name", workout.getName()));
        }
        return WorkoutResponse.from(workout);
    }

    /**
     * Remoção física, só para treino SEM conclusões (nada de histórico a perder). Os itens saem junto
     * (ON DELETE CASCADE de workout_exercises); workout_sessions tem ON DELETE RESTRICT como segunda barreira.
     */
    public void deletePermanently(Long personalId, Long id) {
        Workout workout = locked(personalId, id);
        long completions = sessions.countByWorkoutId(workout.getId());
        if (completions > 0) {
            throw new ConflictException("Este treino tem " + completions
                    + (completions == 1 ? " conclusão registrada" : " conclusões registradas")
                    + " e não pode ser excluído. Arquive-o para tirá-lo do aluno sem perder o histórico.");
        }
        // v0.1.8: execução (mesmo em andamento) também é registro do aluno: não se apaga.
        if (executions.countByWorkoutId(workout.getId()) > 0) {
            throw new ConflictException("O aluno já começou este treino e há exercícios registrados. Arquive-o em vez de excluir.");
        }
        audit.record(workout.getOwnerUserId(), personalId, AuditAction.WORKOUT_DELETED, Ref.workout(workout.getId()),
                Map.of("name", workout.getName()));
        workouts.delete(workout);
    }

    /**
     * Edição do treino. O aluno não muda. Nome sempre pode mudar; a estrutura só muda se o treino nunca
     * foi concluído. Exercícios novos precisam estar ativos na biblioteca; os que JÁ estavam no treino
     * podem continuar mesmo desativados.
     */
    public WorkoutResponse update(Long personalId, Long id, WorkoutUpdateRequest req) {
        // v0.1.8: trava o treino ANTES de checar conclusões. Uma conclusão concorrente (que também trava)
        // espera esta transação terminar, ou esta espera a conclusão e então vê completions > 0 → 409.
        Workout workout = locked(personalId, id);
        List<LoadUnit> units = WorkoutItems.units(req.exercises());
        String previousName = workout.getName();
        String previousDescription = workout.getDescription();
        workout.rename(req.name().trim());
        workout.describe(WorkoutItems.blankToNull(req.description()));
        boolean detailsChanged = !previousName.equals(workout.getName())
                || !java.util.Objects.equals(previousDescription, workout.getDescription());

        if (WorkoutItems.sameStructure(workout, req.exercises(), units)) {
            if (detailsChanged) auditUpdate(workout, personalId, previousName, false);
            return WorkoutResponse.from(workout);
        }
        long completions = sessions.countByWorkoutId(workout.getId());
        if (completions > 0) {
            throw new ConflictException("Este treino já foi concluído; só o nome pode ser alterado. "
                    + "Para mudar exercícios, séries ou descanso, crie um novo treino (o histórico deste fica preservado).");
        }

        Set<Long> alreadyInWorkout = new HashSet<>();
        workout.getExercises().forEach(item -> alreadyInWorkout.add(item.getExercise().getId()));
        List<Long> requestedIds = req.exercises().stream().map(WorkoutExerciseRequest::exerciseId).distinct().toList();
        Map<Long, Exercise> owned = exercises.findAllByIdInAndPersonalId(requestedIds, personalId)
                .stream()
                .filter(exercise -> exercise.isActive() || alreadyInWorkout.contains(exercise.getId()))
                .collect(Collectors.toMap(Exercise::getId, Function.identity()));
        for (Long exerciseId : requestedIds) {
            if (!owned.containsKey(exerciseId)) {
                throw new NotFoundException("Exercício", exerciseId);
            }
        }

        // Apaga os itens antigos ANTES de inserir os novos (posição é UNIQUE por treino).
        workout.clearExercises();
        workouts.flush();
        addItems(workout, req.exercises(), units, owned);
        Workout saved = workouts.saveAndFlush(workout);
        auditUpdate(saved, personalId, previousName, true);
        return WorkoutResponse.from(saved);
    }

    private void auditUpdate(Workout workout, Long personalId, String previousName, boolean structureChanged) {
        Map<String, Object> details = new java.util.LinkedHashMap<>();
        details.put("name", workout.getName());
        if (!previousName.equals(workout.getName())) details.put("previousName", previousName);
        details.put("structureChanged", structureChanged);
        audit.record(workout.getOwnerUserId(), personalId, AuditAction.WORKOUT_UPDATED, Ref.workout(workout.getId()), details);
    }

    private static void addItems(Workout workout, List<WorkoutExerciseRequest> items, List<LoadUnit> units, Map<Long, Exercise> owned) {
        for (int i = 0; i < items.size(); i++) {
            WorkoutExerciseRequest item = items.get(i);
            workout.addExercise(owned.get(item.exerciseId()), item.sets(), item.repetitions(), item.restSeconds(),
                    units.get(i) == null ? null : item.load(), units.get(i), WorkoutItems.blankToNull(item.notes()));
        }
    }

    @Transactional(readOnly = true)
    public List<WorkoutSessionResponse> listSessions(Long personalId, Long workoutId) {
        Workout workout = getOwned(personalId, workoutId);
        return sessions.findAllByWorkoutIdOrderByCompletedAtDesc(workout.getId())
                .stream()
                .map(WorkoutSessionResponse::from)
                .toList();
    }

    private Workout locked(Long personalId, Long id) {
        return workouts.lockOwned(id, personalId).orElseThrow(() -> new NotFoundException("Treino", id));
    }

    private Workout getOwned(Long personalId, Long id) {
        return workouts.findByIdAndPersonalId(id, personalId)
                .orElseThrow(() -> new NotFoundException("Treino", id));
    }
}

package br.com.stepup.workout;

import br.com.stepup.common.exception.NotFoundException;
import br.com.stepup.exercise.Exercise;
import br.com.stepup.exercise.ExerciseRepository;
import br.com.stepup.student.Student;
import br.com.stepup.student.StudentRepository;
import br.com.stepup.workout.dto.WorkoutExerciseRequest;
import br.com.stepup.workout.dto.WorkoutRequest;
import br.com.stepup.workout.dto.WorkoutResponse;
import br.com.stepup.workout.dto.WorkoutSessionResponse;
import br.com.stepup.workout.dto.WorkoutSummaryResponse;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.Map;
import java.util.function.Function;
import java.util.stream.Collectors;

/** Lado do PERSONAL: montar, atribuir, consultar e desativar treinos; consultar conclusões. */
@Service
@Transactional
public class WorkoutService {

    private final WorkoutRepository workouts;
    private final WorkoutSessionRepository sessions;
    private final StudentRepository students;
    private final ExerciseRepository exercises;
    private final WorkoutSummaries summaries;

    public WorkoutService(WorkoutRepository workouts, WorkoutSessionRepository sessions,
                          StudentRepository students, ExerciseRepository exercises, WorkoutSummaries summaries) {
        this.workouts = workouts;
        this.sessions = sessions;
        this.students = students;
        this.exercises = exercises;
        this.summaries = summaries;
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

        Workout workout = new Workout(personalId, student, req.name().trim());
        for (WorkoutExerciseRequest item : req.exercises()) {
            Exercise exercise = owned.get(item.exerciseId());
            if (exercise == null) {
                throw new NotFoundException("Exercício", item.exerciseId());
            }
            workout.addExercise(exercise, item.sets(), item.repetitions(), item.restSeconds());
        }
        return WorkoutResponse.from(workouts.save(workout));
    }

    @Transactional(readOnly = true)
    public List<WorkoutSummaryResponse> list(Long personalId, Long studentId) {
        List<Workout> result = (studentId == null)
                ? workouts.findAllByPersonalIdAndActiveTrueOrderByCreatedAtDesc(personalId)
                : workouts.findAllByPersonalIdAndStudentIdAndActiveTrueOrderByCreatedAtDesc(personalId, studentId);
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

    /** Exclusão lógica: o aluno deixa de ver e de concluir; conclusões ficam preservadas. */
    public void delete(Long personalId, Long id) {
        getOwned(personalId, id).deactivate();
    }

    @Transactional(readOnly = true)
    public List<WorkoutSessionResponse> listSessions(Long personalId, Long workoutId) {
        Workout workout = getOwned(personalId, workoutId);
        return sessions.findAllByWorkoutIdOrderByCompletedAtDesc(workout.getId())
                .stream()
                .map(WorkoutSessionResponse::from)
                .toList();
    }

    private Workout getOwned(Long personalId, Long id) {
        return workouts.findByIdAndPersonalId(id, personalId)
                .orElseThrow(() -> new NotFoundException("Treino", id));
    }
}

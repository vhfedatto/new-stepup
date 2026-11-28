package br.com.stepup.workout;

import br.com.stepup.common.exception.NotFoundException;
import br.com.stepup.student.Student;
import br.com.stepup.student.StudentRepository;
import br.com.stepup.workout.dto.WorkoutResponse;
import br.com.stepup.workout.dto.WorkoutSessionResponse;
import br.com.stepup.workout.dto.WorkoutSummaryResponse;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.UUID;

/**
 * Lado do ALUNO. O aluno é sempre resolvido a partir do usuário autenticado (users.id do token);
 * nenhum studentId vem do cliente. Treino de outro aluno ou arquivado = 404.
 * v0.1.8: o aluno pode ter um vínculo por personal; vê os treinos ativos de todos os vínculos ativos.
 */
@Service
@Transactional
public class StudentWorkoutService {

    private final WorkoutRepository workouts;
    private final WorkoutSessionRepository sessions;
    private final StudentRepository students;
    private final WorkoutSummaries summaries;

    public StudentWorkoutService(WorkoutRepository workouts, WorkoutSessionRepository sessions,
                                 StudentRepository students, WorkoutSummaries summaries) {
        this.workouts = workouts;
        this.sessions = sessions;
        this.students = students;
        this.summaries = summaries;
    }

    @Transactional(readOnly = true)
    public List<WorkoutSummaryResponse> list(Long userId) {
        List<Long> links = linkIds(userId);
        if (links.isEmpty()) return List.of();
        return summaries.of(workouts.findAllByStudentIdInAndActiveTrueOrderByCreatedAtDesc(links));
    }

    @Transactional(readOnly = true)
    public WorkoutResponse findById(Long userId, Long workoutId) {
        return WorkoutResponse.from(workouts.findByIdAndStudentIdInAndActiveTrue(workoutId, linkIds(userId))
                .orElseThrow(() -> new NotFoundException("Treino", workoutId)));
    }

    /**
     * Conclusão direta (contrato original, sem detalhe por exercício), idempotente pela {@code requestId}.
     * v0.1.8: trava o treino antes de gravar, serializando com a edição estrutural do personal.
     */
    public Completion complete(Long userId, Long workoutId, UUID requestId) {
        Workout workout = lockedForStudent(userId, workoutId);
        boolean created = sessions.insertIfAbsent(workout.getId(), requestId) == 1;
        WorkoutSession session = sessions.findByWorkoutIdAndRequestId(workout.getId(), requestId)
                .orElseThrow(() -> new IllegalStateException("Conclusão não encontrada após o INSERT"));
        return new Completion(WorkoutSessionResponse.from(session), created);
    }

    /** created = false quando a chave já tinha sido usada (resposta é a conclusão original). */
    public record Completion(WorkoutSessionResponse session, boolean created) {
    }

    /** Treino ativo de um vínculo ativo do aluno, travado para esta transação (404 se não for dele). */
    public Workout lockedForStudent(Long userId, Long workoutId) {
        List<Long> links = linkIds(userId);
        if (links.isEmpty()) throw new NotFoundException("Treino", workoutId);
        return workouts.lockForStudent(workoutId, links).orElseThrow(() -> new NotFoundException("Treino", workoutId));
    }

    public List<Long> linkIds(Long userId) {
        return students.findAllByUserIdAndActiveTrue(userId).stream().map(Student::getId).toList();
    }
}

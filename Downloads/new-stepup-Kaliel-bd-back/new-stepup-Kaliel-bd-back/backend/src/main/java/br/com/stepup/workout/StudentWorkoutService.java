package br.com.stepup.workout;

import br.com.stepup.common.exception.NotFoundException;
import br.com.stepup.common.exception.UnauthorizedException;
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
 * nenhum studentId vem do cliente. Treino de outro aluno ou desativado = 404.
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
        return summaries.of(workouts.findAllByStudentIdAndActiveTrueOrderByCreatedAtDesc(studentOf(userId).getId()));
    }

    @Transactional(readOnly = true)
    public WorkoutResponse findById(Long userId, Long workoutId) {
        return WorkoutResponse.from(getOwned(userId, workoutId));
    }

    /**
     * Registra a conclusão de forma idempotente: repetir a chamada com a mesma {@code requestId}
     * (duplo clique, retry, requisições simultâneas) devolve a MESMA conclusão, sem criar outra.
     * Uma chave nova registra uma conclusão nova (o treino pode ser concluído várias vezes).
     */
    public Completion complete(Long userId, Long workoutId, UUID requestId) {
        Workout workout = getOwned(userId, workoutId);
        boolean created = sessions.insertIfAbsent(workout.getId(), requestId) == 1;
        WorkoutSession session = sessions.findByWorkoutIdAndRequestId(workout.getId(), requestId)
                .orElseThrow(() -> new IllegalStateException("Conclusão não encontrada após o INSERT"));
        return new Completion(WorkoutSessionResponse.from(session), created);
    }

    /** created = false quando a chave já tinha sido usada (resposta é a conclusão original). */
    public record Completion(WorkoutSessionResponse session, boolean created) {
    }

    private Workout getOwned(Long userId, Long workoutId) {
        return workouts.findByIdAndStudentIdAndActiveTrue(workoutId, studentOf(userId).getId())
                .orElseThrow(() -> new NotFoundException("Treino", workoutId));
    }

    private Student studentOf(Long userId) {
        return students.findByUserIdAndActiveTrue(userId)
                .orElseThrow(() -> new UnauthorizedException("Perfil de aluno não encontrado ou desativado"));
    }
}

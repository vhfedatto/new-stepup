package br.com.stepup.workout;

import br.com.stepup.common.exception.NotFoundException;
import br.com.stepup.common.security.CurrentPersonalProvider;
import br.com.stepup.student.Student;
import br.com.stepup.student.StudentRepository;
import br.com.stepup.workout.dto.WorkoutResponse;
import br.com.stepup.workout.dto.WorkoutSummaryResponse;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

import java.util.List;

/**
 * v0.1.2 — treinos PRÓPRIOS do aluno, na visão do personal, só com a permissão "treinos próprios" do vínculo
 * ({id} = vínculo). Somente leitura: não existe rota para o personal alterar um treino independente.
 */
@RestController
@RequestMapping("/students/{id}/independent-workouts")
public class SharedWorkoutsController {

    private final StudentRepository links;
    private final WorkoutRepository workouts;
    private final WorkoutSummaries summaries;
    private final CurrentPersonalProvider currentPersonal;

    public SharedWorkoutsController(StudentRepository links, WorkoutRepository workouts, WorkoutSummaries summaries,
                                    CurrentPersonalProvider currentPersonal) {
        this.links = links;
        this.workouts = workouts;
        this.summaries = summaries;
        this.currentPersonal = currentPersonal;
    }

    /** shared = false: o aluno não compartilhou (lista vazia; nada é revelado, nem a quantidade). */
    public record SharedWorkouts(boolean shared, List<WorkoutSummaryResponse> workouts) {
    }

    @GetMapping
    @Transactional(readOnly = true)
    public SharedWorkouts list(@PathVariable Long id) {
        Student link = link(id);
        if (!link.trainingScopes().independentWorkouts()) return new SharedWorkouts(false, List.of());
        return new SharedWorkouts(true, summaries.of(workouts.findAllByOwnerUserIdAndOriginAndActiveTrueOrderByCreatedAtDesc(
                link.getUser().getId(), WorkoutOrigin.INDEPENDENT)));
    }

    @GetMapping("/{workoutId}")
    @Transactional(readOnly = true)
    public WorkoutResponse detail(@PathVariable Long id, @PathVariable Long workoutId) {
        Student link = link(id);
        if (!link.trainingScopes().independentWorkouts()) throw new NotFoundException("Treino", workoutId);
        return workouts.findByIdAndOwnerUserId(workoutId, link.getUser().getId())
                .filter(w -> w.isIndependent() && w.isActive())
                .map(WorkoutResponse::from)
                .orElseThrow(() -> new NotFoundException("Treino", workoutId));
    }

    private Student link(Long id) {
        return links.findByIdAndPersonalIdAndActiveTrue(id, currentPersonal.getCurrentPersonalId())
                .filter(l -> l.getUser().isActive())
                .orElseThrow(() -> new NotFoundException("Aluno", id));
    }
}

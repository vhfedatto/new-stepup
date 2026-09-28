package br.com.stepup.workout;

import br.com.stepup.common.security.CurrentPersonalProvider;
import br.com.stepup.workout.dto.WorkoutSummaryResponse;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

/**
 * Treinos de um aluno, na visão do PERSONAL: endpoint de referência do plano
 * ("Workouts GET /students/{id}/workouts — lista por aluno"). Fica no domínio workout
 * para não mexer no StudentController (STEP-06).
 */
@RestController
@RequestMapping("/students/{studentId}/workouts")
public class PersonalStudentWorkoutController {

    private final WorkoutService service;
    private final CurrentPersonalProvider currentPersonal;

    public PersonalStudentWorkoutController(WorkoutService service, CurrentPersonalProvider currentPersonal) {
        this.service = service;
        this.currentPersonal = currentPersonal;
    }

    /** Treinos ativos do aluno, mais recentes primeiro. 404 se o aluno não for deste personal. */
    @GetMapping
    public List<WorkoutSummaryResponse> list(@PathVariable Long studentId) {
        return service.listByStudent(currentPersonal.getCurrentPersonalId(), studentId);
    }
}

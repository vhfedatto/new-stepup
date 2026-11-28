package br.com.stepup.execution;

import br.com.stepup.common.exception.NotFoundException;
import br.com.stepup.common.security.CurrentPersonalProvider;
import br.com.stepup.execution.dto.ExecutionResponse;
import br.com.stepup.workout.WorkoutRepository;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

/**
 * Detalhe por exercício das conclusões de um treino do personal (somente leitura).
 * Conclusões antigas (antes do registro individual) não aparecem aqui; continuam em /workouts/{id}/sessions.
 */
@RestController
@RequestMapping("/workouts/{id}/executions")
public class PersonalExecutionController {

    private final WorkoutRepository workouts;
    private final WorkoutExecutionRepository executions;
    private final CurrentPersonalProvider currentPersonal;

    public PersonalExecutionController(WorkoutRepository workouts, WorkoutExecutionRepository executions,
                                       CurrentPersonalProvider currentPersonal) {
        this.workouts = workouts;
        this.executions = executions;
        this.currentPersonal = currentPersonal;
    }

    @GetMapping
    @Transactional(readOnly = true)
    public List<ExecutionResponse> completed(@PathVariable Long id) {
        workouts.findByIdAndPersonalId(id, currentPersonal.getCurrentPersonalId())
                .orElseThrow(() -> new NotFoundException("Treino", id));
        return executions.findAllByWorkoutIdAndStatusOrderByCompletedAtDesc(id, ExecutionStatus.COMPLETED)
                .stream().map(ExecutionResponse::from).toList();
    }
}

package br.com.stepup.workout;

import br.com.stepup.common.security.CurrentPersonalProvider;
import br.com.stepup.workout.dto.WorkoutRequest;
import br.com.stepup.workout.dto.WorkoutResponse;
import br.com.stepup.workout.dto.WorkoutSessionResponse;
import br.com.stepup.workout.dto.WorkoutSummaryResponse;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.net.URI;
import java.util.List;

/** Treinos na visão do PERSONAL. */
@RestController
@RequestMapping("/workouts")
public class WorkoutController {

    private final WorkoutService service;
    private final CurrentPersonalProvider currentPersonal;

    public WorkoutController(WorkoutService service, CurrentPersonalProvider currentPersonal) {
        this.service = service;
        this.currentPersonal = currentPersonal;
    }

    /** ?studentId= filtra por aluno (id de outro personal simplesmente devolve lista vazia). */
    @GetMapping
    public List<WorkoutSummaryResponse> list(@RequestParam(required = false) Long studentId) {
        return service.list(currentPersonal.getCurrentPersonalId(), studentId);
    }

    @GetMapping("/{id}")
    public WorkoutResponse findById(@PathVariable Long id) {
        return service.findById(currentPersonal.getCurrentPersonalId(), id);
    }

    @PostMapping
    public ResponseEntity<WorkoutResponse> create(@Valid @RequestBody WorkoutRequest request) {
        WorkoutResponse created = service.create(currentPersonal.getCurrentPersonalId(), request);
        return ResponseEntity.created(URI.create("/workouts/" + created.id())).body(created);
    }

    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void delete(@PathVariable Long id) {
        service.delete(currentPersonal.getCurrentPersonalId(), id);
    }

    /** Conclusões registradas pelo aluno neste treino, mais recentes primeiro. */
    @GetMapping("/{id}/sessions")
    public List<WorkoutSessionResponse> listSessions(@PathVariable Long id) {
        return service.listSessions(currentPersonal.getCurrentPersonalId(), id);
    }
}

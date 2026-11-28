package br.com.stepup.workout;

import br.com.stepup.common.security.CurrentPersonalProvider;
import br.com.stepup.workout.dto.WorkoutRequest;
import br.com.stepup.workout.dto.WorkoutResponse;
import br.com.stepup.workout.dto.WorkoutSessionResponse;
import br.com.stepup.workout.dto.WorkoutSummaryResponse;
import br.com.stepup.workout.dto.WorkoutUpdateRequest;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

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

    /**
     * ?studentId= filtra por aluno (id de outro personal simplesmente devolve lista vazia).
     * ?status=active (padrão, contrato original) | archived.
     */
    @GetMapping
    public List<WorkoutSummaryResponse> list(@RequestParam(required = false) Long studentId,
                                             @RequestParam(defaultValue = "active") String status) {
        boolean active = switch (status) {
            case "active" -> true;
            case "archived" -> false;
            default -> throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "status deve ser active ou archived");
        };
        return service.list(currentPersonal.getCurrentPersonalId(), studentId, active);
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

    /** Nome sempre; estrutura só se o treino nunca foi concluído (409 caso contrário). O aluno não muda. */
    @PutMapping("/{id}")
    public WorkoutResponse update(@PathVariable Long id, @Valid @RequestBody WorkoutUpdateRequest request) {
        return service.update(currentPersonal.getCurrentPersonalId(), id, request);
    }

    /** Contrato original: DELETE = ARQUIVAR (exclusão lógica). Mantido por compatibilidade; prefira /archive. */
    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void delete(@PathVariable Long id) {
        service.delete(currentPersonal.getCurrentPersonalId(), id);
    }

    @PostMapping("/{id}/archive")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void archive(@PathVariable Long id) {
        service.archive(currentPersonal.getCurrentPersonalId(), id);
    }

    @PostMapping("/{id}/restore")
    public WorkoutResponse restore(@PathVariable Long id) {
        return service.restore(currentPersonal.getCurrentPersonalId(), id);
    }

    /** Remoção física, só para treino sem conclusões (409 se houver histórico). */
    @DeleteMapping("/{id}/permanent")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void deletePermanently(@PathVariable Long id) {
        service.deletePermanently(currentPersonal.getCurrentPersonalId(), id);
    }

    /** Conclusões registradas pelo aluno neste treino, mais recentes primeiro. */
    @GetMapping("/{id}/sessions")
    public List<WorkoutSessionResponse> listSessions(@PathVariable Long id) {
        return service.listSessions(currentPersonal.getCurrentPersonalId(), id);
    }
}

package br.com.stepup.execution;

import br.com.stepup.common.security.CurrentUserProvider;
import br.com.stepup.execution.dto.ExecutionResponse;
import br.com.stepup.execution.dto.RecordExerciseRequest;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.UUID;

import static br.com.stepup.workout.StudentWorkoutController.IDEMPOTENCY_KEY;
import static br.com.stepup.workout.StudentWorkoutController.REPLAYED;

/** Execução do treino pelo ALUNO logado ({id} = treino). */
@RestController
@RequestMapping("/me/workouts/{id}/execution")
public class MeExecutionController {

    private final ExecutionService service;
    private final CurrentUserProvider currentUser;

    public MeExecutionController(ExecutionService service, CurrentUserProvider currentUser) {
        this.service = service;
        this.currentUser = currentUser;
    }

    /** 200 com a execução em andamento; 204 se o treino não foi iniciado. */
    @GetMapping
    public ResponseEntity<ExecutionResponse> current(@PathVariable Long id) {
        return service.current(userId(), id).map(ResponseEntity::ok).orElseGet(() -> ResponseEntity.noContent().build());
    }

    /** Inicia (201) ou retoma a execução em andamento (200). */
    @PostMapping
    public ResponseEntity<ExecutionResponse> start(@PathVariable Long id) {
        ExecutionService.Started result = service.start(userId(), id);
        return ResponseEntity.status(result.created() ? HttpStatus.CREATED : HttpStatus.OK).body(result.execution());
    }

    @PutMapping("/exercises/{position}")
    public ExecutionResponse record(@PathVariable Long id, @PathVariable int position, @Valid @RequestBody RecordExerciseRequest request) {
        return service.record(userId(), id, position, request);
    }

    @DeleteMapping("/exercises/{position}")
    public ExecutionResponse undo(@PathVariable Long id, @PathVariable int position) {
        return service.undo(userId(), id, position);
    }

    /** Header {@code Idempotency-Key} obrigatório: 201 = concluído agora; 200 + Idempotent-Replayed = repetição. */
    @PostMapping("/finish")
    public ResponseEntity<ExecutionResponse> finish(@PathVariable Long id, @RequestHeader(IDEMPOTENCY_KEY) UUID requestId) {
        ExecutionService.Finished result = service.finish(userId(), id, requestId);
        return result.created()
                ? ResponseEntity.status(HttpStatus.CREATED).body(result.execution())
                : ResponseEntity.ok().header(REPLAYED, "true").body(result.execution());
    }

    private Long userId() {
        return currentUser.getCurrentUser().id();
    }
}

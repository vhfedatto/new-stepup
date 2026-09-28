package br.com.stepup.workout;

import br.com.stepup.common.security.CurrentUserProvider;
import br.com.stepup.workout.dto.WorkoutResponse;
import br.com.stepup.workout.dto.WorkoutSessionResponse;
import br.com.stepup.workout.dto.WorkoutSummaryResponse;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.UUID;

/** Treinos na visão do ALUNO logado ("me" = o próprio usuário do token). */
@RestController
@RequestMapping("/me/workouts")
public class StudentWorkoutController {

    public static final String IDEMPOTENCY_KEY = "Idempotency-Key";
    public static final String REPLAYED = "Idempotent-Replayed";

    private final StudentWorkoutService service;
    private final CurrentUserProvider currentUser;

    public StudentWorkoutController(StudentWorkoutService service, CurrentUserProvider currentUser) {
        this.service = service;
        this.currentUser = currentUser;
    }

    @GetMapping
    public List<WorkoutSummaryResponse> list() {
        return service.list(currentUser.getCurrentUser().id());
    }

    @GetMapping("/{id}")
    public WorkoutResponse findById(@PathVariable Long id) {
        return service.findById(currentUser.getCurrentUser().id(), id);
    }

    /**
     * Registra uma conclusão agora (hora do servidor). Sem corpo.
     * Header obrigatório {@value #IDEMPOTENCY_KEY}: UUID gerado pelo front UMA vez por intenção de
     * concluir e reenviado em qualquer repetição. 201 = conclusão criada; 200 + header
     * {@value #REPLAYED} = chave já usada, devolve a conclusão original. Contrato: README.md.
     */
    @PostMapping("/{id}/sessions")
    public ResponseEntity<WorkoutSessionResponse> complete(@PathVariable Long id,
                                                           @RequestHeader(IDEMPOTENCY_KEY) UUID requestId) {
        StudentWorkoutService.Completion result = service.complete(currentUser.getCurrentUser().id(), id, requestId);
        if (result.created()) {
            return ResponseEntity.status(HttpStatus.CREATED).body(result.session());
        }
        return ResponseEntity.ok().header(REPLAYED, "true").body(result.session());
    }
}

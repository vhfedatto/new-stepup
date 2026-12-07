package br.com.stepup.workout;

import br.com.stepup.common.security.CurrentUserProvider;
import br.com.stepup.workout.dto.DuplicateWorkoutRequest;
import br.com.stepup.workout.dto.WorkoutResponse;
import br.com.stepup.workout.dto.WorkoutSessionResponse;
import br.com.stepup.workout.dto.WorkoutSummaryResponse;
import br.com.stepup.workout.dto.WorkoutUpdateRequest;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.net.URI;
import java.util.List;
import java.util.UUID;

/**
 * Treinos na visão do ALUNO logado ("me" = o próprio usuário do token).
 * v0.1.2: o aluno cria e gerencia treinos próprios (INDEPENDENT) sem depender de personal.
 */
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

    /** ?status=active (padrão) | archived (próprios arquivados) | former (prescritos de vínculos encerrados). */
    @GetMapping
    public List<WorkoutSummaryResponse> list(@RequestParam(defaultValue = "active") String status) {
        return service.list(userId(), status);
    }

    @GetMapping("/{id}")
    public WorkoutResponse findById(@PathVariable Long id) {
        return service.findById(userId(), id);
    }

    /** v0.1.2 — cria um treino próprio. Mesmo corpo do PUT (nome, descrição opcional e itens em ordem). */
    @PostMapping
    public ResponseEntity<WorkoutResponse> create(@Valid @RequestBody WorkoutUpdateRequest request) {
        WorkoutResponse created = service.create(userId(), request);
        return ResponseEntity.created(URI.create("/me/workouts/" + created.id())).body(created);
    }

    /** Só treinos próprios (prescrito = 403). */
    @PutMapping("/{id}")
    public WorkoutResponse update(@PathVariable Long id, @Valid @RequestBody WorkoutUpdateRequest request) {
        return service.update(userId(), id, request);
    }

    /** Cópia independente de qualquer treino visível ao aluno (inclusive prescrito). O original não muda. */
    @PostMapping("/{id}/duplicate")
    public ResponseEntity<WorkoutResponse> duplicate(@PathVariable Long id, @Valid @RequestBody(required = false) DuplicateWorkoutRequest request) {
        WorkoutResponse created = service.duplicate(userId(), id, request == null ? null : request.name());
        return ResponseEntity.created(URI.create("/me/workouts/" + created.id())).body(created);
    }

    @PostMapping("/{id}/archive")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void archive(@PathVariable Long id) {
        service.archive(userId(), id);
    }

    @PostMapping("/{id}/restore")
    public WorkoutResponse restore(@PathVariable Long id) {
        return service.restore(userId(), id);
    }

    /** Exclusão física de treino próprio SEM nenhum registro de execução (409 caso contrário). */
    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void delete(@PathVariable Long id) {
        service.deletePermanently(userId(), id);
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
        StudentWorkoutService.Completion result = service.complete(userId(), id, requestId);
        if (result.created()) {
            return ResponseEntity.status(HttpStatus.CREATED).body(result.session());
        }
        return ResponseEntity.ok().header(REPLAYED, "true").body(result.session());
    }

    private Long userId() {
        return currentUser.getCurrentUser().id();
    }
}

package br.com.stepup.exercise;

import br.com.stepup.common.security.CurrentUserProvider;
import br.com.stepup.exercise.dto.ExerciseResponse;
import br.com.stepup.exercise.dto.StudentExerciseRequest;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.net.URI;
import java.util.List;

/** v0.1.2 — biblioteca do aluno: catálogo global + exercícios próprios. */
@RestController
@RequestMapping("/me/exercises")
public class StudentExerciseController {

    private final StudentExerciseService service;
    private final CurrentUserProvider currentUser;

    public StudentExerciseController(StudentExerciseService service, CurrentUserProvider currentUser) {
        this.service = service;
        this.currentUser = currentUser;
    }

    /** Catálogo ativo + próprios ativos, por nome. Busca e filtros (grupo, equipamento) ficam no cliente. */
    @GetMapping
    public List<ExerciseResponse> list() {
        return service.list(userId());
    }

    @PostMapping
    public ResponseEntity<ExerciseResponse> create(@Valid @RequestBody StudentExerciseRequest request) {
        ExerciseResponse created = service.create(userId(), request);
        return ResponseEntity.created(URI.create("/me/exercises/" + created.id())).body(created);
    }

    @PutMapping("/{id}")
    public ExerciseResponse update(@PathVariable Long id, @Valid @RequestBody StudentExerciseRequest request) {
        return service.update(userId(), id, request);
    }

    /** Arquiva (exclusão lógica). */
    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void archive(@PathVariable Long id) {
        service.archive(userId(), id);
    }

    private Long userId() {
        return currentUser.getCurrentUser().id();
    }
}

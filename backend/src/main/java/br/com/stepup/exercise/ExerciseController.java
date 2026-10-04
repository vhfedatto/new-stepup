package br.com.stepup.exercise;

import br.com.stepup.common.security.CurrentPersonalProvider;
import br.com.stepup.exercise.dto.ExerciseRequest;
import br.com.stepup.exercise.dto.ExerciseResponse;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.net.URI;
import java.util.List;

@RestController
@RequestMapping("/exercises")
public class ExerciseController {

    private final ExerciseService service;
    private final CurrentPersonalProvider currentPersonal;

    public ExerciseController(ExerciseService service, CurrentPersonalProvider currentPersonal) {
        this.service = service;
        this.currentPersonal = currentPersonal;
    }

    @GetMapping
    public List<ExerciseResponse> list() {
        return service.list(currentPersonal.getCurrentPersonalId());
    }

    @GetMapping("/{id}")
    public ExerciseResponse findById(@PathVariable Long id) {
        return service.findById(currentPersonal.getCurrentPersonalId(), id);
    }

    @PostMapping
    public ResponseEntity<ExerciseResponse> create(@Valid @RequestBody ExerciseRequest request) {
        ExerciseResponse created = service.create(currentPersonal.getCurrentPersonalId(), request);
        return ResponseEntity.created(URI.create("/exercises/" + created.id())).body(created);
    }

    @PutMapping("/{id}")
    public ExerciseResponse update(@PathVariable Long id, @Valid @RequestBody ExerciseRequest request) {
        return service.update(currentPersonal.getCurrentPersonalId(), id, request);
    }

    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void delete(@PathVariable Long id) {
        service.delete(currentPersonal.getCurrentPersonalId(), id);
    }
}

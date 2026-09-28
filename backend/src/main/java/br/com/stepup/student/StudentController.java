package br.com.stepup.student;

import br.com.stepup.common.security.CurrentPersonalProvider;
import br.com.stepup.student.dto.StudentRequest;
import br.com.stepup.student.dto.StudentResponse;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.bind.annotation.*;

import java.net.URI;
import java.util.List;

@RestController
@RequestMapping("/students")
public class StudentController {

    private final StudentService service;
    private final CurrentPersonalProvider currentPersonal;

    public StudentController(StudentService service, CurrentPersonalProvider currentPersonal) {
        this.service = service;
        this.currentPersonal = currentPersonal;
    }

    @GetMapping
    public List<StudentResponse> list() {
        return service.list(currentPersonal.getCurrentPersonalId());
    }

    @GetMapping("/{id}")
    public StudentResponse findById(@PathVariable Long id) {
        return service.findById(currentPersonal.getCurrentPersonalId(), id);
    }

    @PostMapping
    public ResponseEntity<StudentResponse> create(
            @Validated(StudentRequest.OnCreate.class) @RequestBody StudentRequest request) {
        StudentResponse created = service.create(currentPersonal.getCurrentPersonalId(), request);
        return ResponseEntity.created(URI.create("/students/" + created.id())).body(created);
    }

    @PutMapping("/{id}")
    public StudentResponse update(@PathVariable Long id, @Valid @RequestBody StudentRequest request) {
        return service.update(currentPersonal.getCurrentPersonalId(), id, request);
    }

    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void delete(@PathVariable Long id) {
        service.delete(currentPersonal.getCurrentPersonalId(), id);
    }
}

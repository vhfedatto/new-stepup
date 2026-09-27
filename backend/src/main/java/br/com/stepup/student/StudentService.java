package br.com.stepup.student;

import br.com.stepup.common.exception.ConflictException;
import br.com.stepup.common.exception.NotFoundException;
import br.com.stepup.student.dto.StudentRequest;
import br.com.stepup.student.dto.StudentResponse;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.Locale;

@Service
@Transactional
public class StudentService {

    private final StudentRepository repository;

    public StudentService(StudentRepository repository) {
        this.repository = repository;
    }

    @Transactional(readOnly = true)
    public List<StudentResponse> list(Long personalId) {
        return repository.findAllByPersonalIdOrderByNameAsc(personalId)
                .stream()
                .map(StudentResponse::from)
                .toList();
    }

    @Transactional(readOnly = true)
    public StudentResponse findById(Long personalId, Long id) {
        return StudentResponse.from(getOwned(personalId, id));
    }

    public StudentResponse create(Long personalId, StudentRequest req) {
        String email = normalizeEmail(req.email());
        if (repository.existsByPersonalIdAndEmail(personalId, email)) {
            throw new ConflictException("Já existe um aluno com o email " + email);
        }
        Student student = new Student(
                personalId,
                req.name().trim(),
                email,
                blankToNull(req.phone()),
                req.birthDate(),
                blankToNull(req.notes())
        );
        return StudentResponse.from(repository.save(student));
    }

    public StudentResponse update(Long personalId, Long id, StudentRequest req) {
        Student student = getOwned(personalId, id);
        String email = normalizeEmail(req.email());
        if (repository.existsByPersonalIdAndEmailAndIdNot(personalId, email, id)) {
            throw new ConflictException("Já existe outro aluno com o email " + email);
        }
        student.update(
                req.name().trim(),
                email,
                blankToNull(req.phone()),
                req.birthDate(),
                blankToNull(req.notes())
        );
        // Entidade gerenciada: o JPA faz o UPDATE no commit. saveAndFlush força agora
        // para o updatedAt voltar preenchido na resposta.
        return StudentResponse.from(repository.saveAndFlush(student));
    }

    public void delete(Long personalId, Long id) {
        Student student = getOwned(personalId, id);
        // TODO Sprint 2: quando existir Workout, decidir a regra (bloquear com 409 se houver treinos,
        // ou excluir em cascata). Por enquanto, exclusão física.
        repository.delete(student);
    }

    private Student getOwned(Long personalId, Long id) {
        return repository.findByIdAndPersonalId(id, personalId)
                .orElseThrow(() -> new NotFoundException("Aluno", id));
    }

    private static String normalizeEmail(String email) {
        return email.trim().toLowerCase(Locale.ROOT);
    }

    private static String blankToNull(String value) {
        return (value == null || value.isBlank()) ? null : value.trim();
    }
}

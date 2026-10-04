package br.com.stepup.student;

import br.com.stepup.common.exception.ConflictException;
import br.com.stepup.common.exception.NotFoundException;
import br.com.stepup.student.dto.StudentRequest;
import br.com.stepup.student.dto.StudentResponse;
import br.com.stepup.user.Role;
import br.com.stepup.user.User;
import br.com.stepup.user.UserRepository;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;

@Service
@Transactional
public class StudentService {

    private final StudentRepository repository;
    private final UserRepository userRepository;
    private final PasswordEncoder passwordEncoder;

    public StudentService(StudentRepository repository, UserRepository userRepository, PasswordEncoder passwordEncoder) {
        this.repository = repository;
        this.userRepository = userRepository;
        this.passwordEncoder = passwordEncoder;
    }

    @Transactional(readOnly = true)
    public List<StudentResponse> list(Long personalId) {
        return repository.findAllByPersonalIdAndActiveTrueOrderByUserNameAsc(personalId)
                .stream()
                .map(StudentResponse::from)
                .toList();
    }

    @Transactional(readOnly = true)
    public StudentResponse findById(Long personalId, Long id) {
        return StudentResponse.from(getOwned(personalId, id));
    }

    /** Cria o usuário STUDENT (login do aluno) e o vínculo com o personal na mesma transação. */
    public StudentResponse create(Long personalId, StudentRequest req) {
        String email = User.normalizeEmail(req.email());
        // Email é único entre TODOS os usuários (é o login), não só entre os alunos deste personal.
        if (userRepository.existsByEmail(email)) {
            throw new ConflictException("Já existe um usuário com o email " + email);
        }
        User user = userRepository.save(
                new User(req.name().trim(), email, passwordEncoder.encode(req.password()), Role.STUDENT));
        Student student = new Student(
                user,
                personalId,
                blankToNull(req.phone()),
                req.birthDate(),
                blankToNull(req.notes())
        );
        return StudentResponse.from(repository.save(student));
    }

    public StudentResponse update(Long personalId, Long id, StudentRequest req) {
        Student student = getOwned(personalId, id);
        User user = student.getUser();
        String email = User.normalizeEmail(req.email());
        if (userRepository.existsByEmailAndIdNot(email, user.getId())) {
            throw new ConflictException("Já existe outro usuário com o email " + email);
        }
        user.updateProfile(req.name().trim(), email);
        if (req.password() != null && !req.password().isBlank()) {
            user.changePassword(passwordEncoder.encode(req.password()));
        }
        student.update(
                blankToNull(req.phone()),
                req.birthDate(),
                blankToNull(req.notes())
        );
        // Entidade gerenciada: o JPA faz o UPDATE no commit. saveAndFlush força agora
        // para o updatedAt voltar preenchido na resposta.
        return StudentResponse.from(repository.saveAndFlush(student));
    }

    /**
     * Exclusão lógica: aluno some das listagens e perde o login, mas treinos e conclusões
     * ficam no banco (histórico). O email continua reservado — reativação fica para depois do MVP.
     */
    public void delete(Long personalId, Long id) {
        getOwned(personalId, id).deactivate();
    }

    private Student getOwned(Long personalId, Long id) {
        return repository.findByIdAndPersonalIdAndActiveTrue(id, personalId)
                .orElseThrow(() -> new NotFoundException("Aluno", id));
    }

    private static String blankToNull(String value) {
        return (value == null || value.isBlank()) ? null : value.trim();
    }
}

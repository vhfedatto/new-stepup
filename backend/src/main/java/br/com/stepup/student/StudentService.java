package br.com.stepup.student;

import br.com.stepup.audit.AuditAction;
import br.com.stepup.audit.TrainingAudit;
import br.com.stepup.common.exception.ConflictException;
import br.com.stepup.common.exception.NotFoundException;
import br.com.stepup.student.dto.StudentRequest;
import br.com.stepup.student.dto.StudentResponse;
import br.com.stepup.user.Role;
import br.com.stepup.profile.ProfileService;
import br.com.stepup.profile.dto.MeasurementRequest;
import br.com.stepup.profile.dto.ProfileRequest;
import br.com.stepup.user.User;
import br.com.stepup.user.UsernameService;
import br.com.stepup.user.UserRepository;
import org.springframework.security.access.AccessDeniedException;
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
    private final UsernameService usernames;
    private final ProfileService profiles;
    private final TrainingAudit audit;

    public StudentService(StudentRepository repository, UserRepository userRepository, PasswordEncoder passwordEncoder,
                          UsernameService usernames, ProfileService profiles, TrainingAudit audit) {
        this.repository = repository;
        this.userRepository = userRepository;
        this.passwordEncoder = passwordEncoder;
        this.usernames = usernames;
        this.profiles = profiles;
        this.audit = audit;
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
        String username = (req.username() == null || req.username().isBlank())
                ? usernames.generateFromName(req.name())
                : usernames.requireAvailable(req.username());
        User user = userRepository.save(
                new User(req.name().trim(), email, username, passwordEncoder.encode(req.password()), Role.STUDENT));
        Student student = new Student(
                user,
                personalId,
                blankToNull(req.phone()),
                req.birthDate(),
                blankToNull(req.notes())
        );
        Student saved = repository.save(student);
        // Ficha inicial opcional: medidas viram o primeiro registro do histórico (autor = personal).
        profiles.setInitialProfile(user.getId(), new ProfileRequest(req.birthDate(), req.goal()), personalId);
        profiles.recordInitial(user.getId(), personalId, new MeasurementRequest(req.weightKg(), req.heightCm(), null));
        return StudentResponse.from(saved);
    }

    public StudentResponse update(Long personalId, Long id, StudentRequest req) {
        Student student = getOwned(personalId, id);
        // Conta vinculada por solicitação pertence ao aluno: o personal não altera nome, e-mail nem senha dela.
        if (student.getOrigin() == LinkOrigin.LINKED) {
            throw new AccessDeniedException("Este aluno tem conta própria: só ele altera nome, e-mail e senha.");
        }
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
     * Encerra o vínculo: o aluno some das listagens deste personal; treinos e conclusões ficam no banco.
     * O LOGIN só é desativado se a conta foi criada por este personal (CREATED) e não há outro vínculo ativo
     * — uma conta vinculada por solicitação, ou que treina com outro personal, continua funcionando.
     */
    public void delete(Long personalId, Long id) {
        Student link = getOwned(personalId, id);
        boolean otherLinks = repository.countByUserIdAndActiveTrueAndIdNot(link.getUser().getId(), link.getId()) > 0;
        link.end(personalId, link.getOrigin() == LinkOrigin.CREATED && !otherLinks);
        // v0.1.2: encerramento auditado; as permissões foram revogadas em Student#end.
        audit.record(link.getUser().getId(), personalId, AuditAction.LINK_ENDED, TrainingAudit.Ref.link(link.getId()),
                java.util.Map.of("kind", "TRAINING", "endedBy", "PERSONAL"));
    }

    private Student getOwned(Long personalId, Long id) {
        return repository.findByIdAndPersonalIdAndActiveTrue(id, personalId)
                .orElseThrow(() -> new NotFoundException("Aluno", id));
    }

    private static String blankToNull(String value) {
        return (value == null || value.isBlank()) ? null : value.trim();
    }
}

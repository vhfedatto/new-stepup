package br.com.stepup.student;

import br.com.stepup.common.exception.ConflictException;
import br.com.stepup.common.exception.NotFoundException;
import br.com.stepup.student.dto.StudentRequest;
import br.com.stepup.student.dto.StudentResponse;
import br.com.stepup.user.Role;
import br.com.stepup.user.User;
import br.com.stepup.profile.ProfileService;
import br.com.stepup.user.UserRepository;
import br.com.stepup.user.UsernameService;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.security.crypto.password.PasswordEncoder;

import java.time.LocalDate;
import java.util.List;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class StudentServiceTest {

    private static final Long PERSONAL = 1L;
    private static final Long OTHER_PERSONAL = 2L;

    @Mock
    private StudentRepository repository;

    @Mock
    private UserRepository userRepository;

    @Mock
    private PasswordEncoder passwordEncoder;

    @Mock
    private UsernameService usernames;

    @Mock
    private ProfileService profiles;

    @Mock
    private br.com.stepup.audit.TrainingAudit audit;

    @InjectMocks
    private StudentService service;

    private StudentRequest request(String name, String email, String password) {
        return new StudentRequest(name, email, password, "  ", LocalDate.of(2000, 5, 10), null, null, null, null, null);
    }

    private Student student(String name, String email) {
        return new Student(new User(name, email, "hash", Role.STUDENT), PERSONAL, null, null, null);
    }

    @Test
    void create_criaUsuarioStudentComSenhaHashEVinculaAoPersonal() {
        when(userRepository.existsByEmail("ana@mail.com")).thenReturn(false);
        when(passwordEncoder.encode("senha-123")).thenReturn("HASH");
        when(usernames.generateFromName("  Ana Souza ")).thenReturn("ana.souza");
        when(userRepository.save(any(User.class))).thenAnswer(inv -> inv.getArgument(0));
        when(repository.save(any(Student.class))).thenAnswer(inv -> inv.getArgument(0));

        StudentResponse res = service.create(PERSONAL, request("  Ana Souza ", " Ana@Mail.com ", "senha-123"));

        ArgumentCaptor<Student> captor = ArgumentCaptor.forClass(Student.class);
        verify(repository).save(captor.capture());
        Student saved = captor.getValue();
        assertThat(saved.getPersonalId()).isEqualTo(PERSONAL);
        assertThat(saved.getUser().getRole()).isEqualTo(Role.STUDENT);
        assertThat(saved.getUser().getName()).isEqualTo("Ana Souza");
        assertThat(saved.getUser().getEmail()).isEqualTo("ana@mail.com");
        assertThat(saved.getUser().getPasswordHash()).isEqualTo("HASH"); // nunca a senha em texto
        assertThat(saved.getUser().getUsername()).isEqualTo("ana.souza"); // v0.1.8: gerado do nome quando não informado
        // vínculo criado pelo personal: origem CREATED com ver/editar a ficha concedidos (o aluno pode revogar)
        assertThat(saved.getOrigin()).isEqualTo(LinkOrigin.CREATED);
        assertThat(saved.canViewMeasurements()).isTrue();
        assertThat(saved.canEditMeasurements()).isTrue();
        assertThat(saved.getPhone()).isNull(); // "  " vira null
        assertThat(res.email()).isEqualTo("ana@mail.com");
    }

    @Test
    void create_emailJaUsadoPorQualquerUsuarioLancaConflictENaoSalva() {
        when(userRepository.existsByEmail("ana@mail.com")).thenReturn(true);

        assertThatThrownBy(() -> service.create(PERSONAL, request("Ana", "ANA@mail.com", "senha-123")))
                .isInstanceOf(ConflictException.class);
        verify(userRepository, never()).save(any());
        verify(repository, never()).save(any());
    }

    @Test
    void findById_alunoDeOutroPersonalRetornaNotFound() {
        when(repository.findByIdAndPersonalIdAndActiveTrue(10L, OTHER_PERSONAL)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> service.findById(OTHER_PERSONAL, 10L))
                .isInstanceOf(NotFoundException.class);
    }

    @Test
    void list_retornaSomenteAlunosAtivosDoPersonal() {
        when(repository.findAllByPersonalIdAndActiveTrueOrderByUserNameAsc(PERSONAL))
                .thenReturn(List.of(student("Ana", "ana@mail.com")));

        List<StudentResponse> res = service.list(PERSONAL);

        assertThat(res).hasSize(1);
        assertThat(res.get(0).name()).isEqualTo("Ana");
    }

    @Test
    void update_alteraCamposPermitidosSemTrocarSenhaQuandoNaoInformada() {
        Student existing = student("Ana", "ana@mail.com");
        when(repository.findByIdAndPersonalIdAndActiveTrue(10L, PERSONAL)).thenReturn(Optional.of(existing));
        when(userRepository.existsByEmailAndIdNot("ana.nova@mail.com", null)).thenReturn(false);
        when(repository.saveAndFlush(existing)).thenReturn(existing);

        StudentResponse res = service.update(PERSONAL, 10L, request("Ana Nova", "ana.nova@mail.com", null));

        assertThat(res.name()).isEqualTo("Ana Nova");
        assertThat(existing.getUser().getEmail()).isEqualTo("ana.nova@mail.com");
        assertThat(existing.getUser().getPasswordHash()).isEqualTo("hash");
        assertThat(existing.getPersonalId()).isEqualTo(PERSONAL);
        verifyNoInteractions(passwordEncoder);
    }

    @Test
    void update_emailDeOutroUsuarioLancaConflict() {
        Student existing = student("Ana", "ana@mail.com");
        when(repository.findByIdAndPersonalIdAndActiveTrue(10L, PERSONAL)).thenReturn(Optional.of(existing));
        when(userRepository.existsByEmailAndIdNot("bia@mail.com", null)).thenReturn(true);

        assertThatThrownBy(() -> service.update(PERSONAL, 10L, request("Ana", "bia@mail.com", null)))
                .isInstanceOf(ConflictException.class);
        verify(repository, never()).saveAndFlush(any());
    }

    @Test
    void delete_desativaAlunoELoginSemApagar() {
        Student existing = student("Ana", "ana@mail.com");
        when(repository.findByIdAndPersonalIdAndActiveTrue(10L, PERSONAL)).thenReturn(Optional.of(existing));

        service.delete(PERSONAL, 10L);

        assertThat(existing.isActive()).isFalse();
        assertThat(existing.getUser().isActive()).isFalse();
        verify(repository, never()).delete(any());
    }

    @Test
    void delete_idInexistenteLancaNotFound() {
        when(repository.findByIdAndPersonalIdAndActiveTrue(99L, PERSONAL)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> service.delete(PERSONAL, 99L))
                .isInstanceOf(NotFoundException.class);
    }
}

package br.com.stepup.student;

import br.com.stepup.common.exception.ConflictException;
import br.com.stepup.common.exception.NotFoundException;
import br.com.stepup.student.dto.StudentRequest;
import br.com.stepup.student.dto.StudentResponse;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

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

    @InjectMocks
    private StudentService service;

    private StudentRequest request(String name, String email) {
        return new StudentRequest(name, email, "  ", LocalDate.of(2000, 5, 10), null);
    }

    @Test
    void create_normalizaDadosESalvaVinculadoAoPersonal() {
        when(repository.existsByPersonalIdAndEmail(PERSONAL, "ana@mail.com")).thenReturn(false);
        when(repository.save(any(Student.class))).thenAnswer(inv -> inv.getArgument(0));

        StudentResponse res = service.create(PERSONAL, request("  Ana Souza ", " Ana@Mail.com "));

        ArgumentCaptor<Student> captor = ArgumentCaptor.forClass(Student.class);
        verify(repository).save(captor.capture());
        Student saved = captor.getValue();
        assertThat(saved.getPersonalId()).isEqualTo(PERSONAL);
        assertThat(saved.getName()).isEqualTo("Ana Souza");
        assertThat(saved.getEmail()).isEqualTo("ana@mail.com");
        assertThat(saved.getPhone()).isNull(); // "  " vira null
        assertThat(res.email()).isEqualTo("ana@mail.com");
    }

    @Test
    void create_emailDuplicadoLancaConflictENaoSalva() {
        when(repository.existsByPersonalIdAndEmail(PERSONAL, "ana@mail.com")).thenReturn(true);

        assertThatThrownBy(() -> service.create(PERSONAL, request("Ana", "ana@mail.com")))
                .isInstanceOf(ConflictException.class);
        verify(repository, never()).save(any());
    }

    @Test
    void findById_alunoDeOutroPersonalRetornaNotFound() {
        when(repository.findByIdAndPersonalId(10L, OTHER_PERSONAL)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> service.findById(OTHER_PERSONAL, 10L))
                .isInstanceOf(NotFoundException.class);
    }

    @Test
    void list_retornaSomenteAlunosDoPersonal() {
        Student s = new Student(PERSONAL, "Ana", "ana@mail.com", null, null, null);
        when(repository.findAllByPersonalIdOrderByNameAsc(PERSONAL)).thenReturn(List.of(s));

        List<StudentResponse> res = service.list(PERSONAL);

        assertThat(res).hasSize(1);
        assertThat(res.get(0).name()).isEqualTo("Ana");
        verify(repository).findAllByPersonalIdOrderByNameAsc(PERSONAL);
    }

    @Test
    void update_alteraCamposPermitidos() {
        Student existing = new Student(PERSONAL, "Ana", "ana@mail.com", null, null, null);
        when(repository.findByIdAndPersonalId(10L, PERSONAL)).thenReturn(Optional.of(existing));
        when(repository.existsByPersonalIdAndEmailAndIdNot(PERSONAL, "ana.nova@mail.com", 10L)).thenReturn(false);
        when(repository.saveAndFlush(existing)).thenReturn(existing);

        StudentResponse res = service.update(PERSONAL, 10L, request("Ana Nova", "ana.nova@mail.com"));

        assertThat(res.name()).isEqualTo("Ana Nova");
        assertThat(existing.getEmail()).isEqualTo("ana.nova@mail.com");
        assertThat(existing.getPersonalId()).isEqualTo(PERSONAL);
    }

    @Test
    void update_emailDeOutroAlunoLancaConflict() {
        Student existing = new Student(PERSONAL, "Ana", "ana@mail.com", null, null, null);
        when(repository.findByIdAndPersonalId(10L, PERSONAL)).thenReturn(Optional.of(existing));
        when(repository.existsByPersonalIdAndEmailAndIdNot(PERSONAL, "bia@mail.com", 10L)).thenReturn(true);

        assertThatThrownBy(() -> service.update(PERSONAL, 10L, request("Ana", "bia@mail.com")))
                .isInstanceOf(ConflictException.class);
        verify(repository, never()).saveAndFlush(any());
    }

    @Test
    void delete_idInexistenteLancaNotFound() {
        when(repository.findByIdAndPersonalId(99L, PERSONAL)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> service.delete(PERSONAL, 99L))
                .isInstanceOf(NotFoundException.class);
        verify(repository, never()).delete(any());
    }
}

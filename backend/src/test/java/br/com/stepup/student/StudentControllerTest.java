package br.com.stepup.student;

import br.com.stepup.common.exception.ConflictException;
import br.com.stepup.common.exception.GlobalExceptionHandler;
import br.com.stepup.common.exception.NotFoundException;
import br.com.stepup.common.security.CurrentPersonalProvider;
import br.com.stepup.student.dto.StudentRequest;
import br.com.stepup.student.dto.StudentResponse;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import java.time.Instant;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

/** Teste da camada HTTP (status, validação, formato de erro) sem subir o banco. */
class StudentControllerTest {

    private StudentService service;
    private MockMvc mvc;

    @BeforeEach
    void setUp() {
        service = mock(StudentService.class);
        CurrentPersonalProvider provider = mock(CurrentPersonalProvider.class);
        when(provider.getCurrentPersonalId()).thenReturn(1L);

        mvc = MockMvcBuilders.standaloneSetup(new StudentController(service, provider))
                .setControllerAdvice(new GlobalExceptionHandler())
                .build();
    }

    @Test
    void post_valido_retorna201ComLocation() throws Exception {
        when(service.create(eq(1L), any(StudentRequest.class))).thenReturn(
                new StudentResponse(5L, "Ana", "ana@mail.com", null, null, null, Instant.now(), Instant.now(),
                        "ana", LinkOrigin.CREATED, true, true));

        mvc.perform(post("/students").contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"name":"Ana","email":"ana@mail.com","password":"senha-123"}
                                """))
                .andExpect(status().isCreated())
                .andExpect(header().string("Location", "/students/5"))
                .andExpect(jsonPath("$.id").value(5));
    }

    @Test
    void post_semNomeEEmailInvalido_retorna400ComCampos() throws Exception {
        mvc.perform(post("/students").contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"name":"","email":"nao-e-email"}
                                """))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.fieldErrors.name").exists())
                .andExpect(jsonPath("$.fieldErrors.email").exists());
        verifyNoInteractions(service);
    }

    @Test
    void post_semSenha_retorna400NoCampoPassword() throws Exception {
        mvc.perform(post("/students").contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"name":"Ana","email":"ana@mail.com"}
                                """))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.fieldErrors.password").exists());
        verifyNoInteractions(service);
    }

    @Test
    void put_semSenha_eValido() throws Exception {
        when(service.update(eq(1L), eq(5L), any())).thenReturn(
                new StudentResponse(5L, "Ana", "ana@mail.com", null, null, null, Instant.now(), Instant.now(),
                        "ana", LinkOrigin.CREATED, true, true));

        mvc.perform(put("/students/5").contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"name":"Ana","email":"ana@mail.com"}
                                """))
                .andExpect(status().isOk());
    }

    @Test
    void post_jsonMalformado_retorna400() throws Exception {
        mvc.perform(post("/students").contentType(MediaType.APPLICATION_JSON).content("{ quebrado"))
                .andExpect(status().isBadRequest());
    }

    @Test
    void post_emailDuplicado_retorna409() throws Exception {
        when(service.create(eq(1L), any())).thenThrow(new ConflictException("duplicado"));

        mvc.perform(post("/students").contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"name":"Ana","email":"ana@mail.com","password":"senha-123"}
                                """))
                .andExpect(status().isConflict());
    }

    @Test
    void get_idInexistente_retorna404() throws Exception {
        when(service.findById(1L, 99L)).thenThrow(new NotFoundException("Aluno", 99L));

        mvc.perform(get("/students/99"))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.status").value(404));
    }

    @Test
    void get_idNaoNumerico_retorna400() throws Exception {
        mvc.perform(get("/students/abc"))
                .andExpect(status().isBadRequest());
    }

    @Test
    void delete_existente_retorna204() throws Exception {
        mvc.perform(delete("/students/5"))
                .andExpect(status().isNoContent());
        verify(service).delete(1L, 5L);
    }
}

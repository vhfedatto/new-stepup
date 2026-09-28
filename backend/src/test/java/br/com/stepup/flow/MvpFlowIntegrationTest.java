package br.com.stepup.flow;

import br.com.stepup.support.IntegrationTest;
import br.com.stepup.user.Role;
import br.com.stepup.user.User;
import br.com.stepup.user.UserRepository;
import com.jayway.jsonpath.JsonPath;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.hasSize;
import static org.hamcrest.Matchers.nullValue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Fluxo do MVP ponta a ponta, só pela API HTTP (com segurança real e PostgreSQL real):
 * personal loga → cadastra aluno e exercícios → monta e atribui treino → aluno loga, vê e conclui
 * → personal consulta a conclusão. Mais os casos de acesso indevido e ids inexistentes.
 */
@IntegrationTest
class MvpFlowIntegrationTest {

    private static final String PASSWORD = "senha-forte-123";
    private static final long MISSING_ID = 999_999_999L;

    @Autowired MockMvc mvc;
    @Autowired UserRepository users;
    @Autowired PasswordEncoder passwordEncoder;
    @Autowired JdbcTemplate jdbc;

    /** Personal não tem cadastro pela API no MVP: é criado direto no banco (como o seed de dev). */
    private String personalEmail;
    private String personal;      // token do personal A
    private String otherPersonal; // token do personal B

    @BeforeEach
    void setUp() throws Exception {
        personalEmail = newEmail("personal");
        users.save(new User("Personal A", personalEmail, passwordEncoder.encode(PASSWORD), Role.PERSONAL));
        String otherEmail = newEmail("outro");
        users.save(new User("Personal B", otherEmail, passwordEncoder.encode(PASSWORD), Role.PERSONAL));
        personal = login(personalEmail, PASSWORD);
        otherPersonal = login(otherEmail, PASSWORD);
    }

    // ================================================================ fluxo feliz

    @Test
    void fluxoCompleto_personalMontaTreino_alunoVeEConclui_personalConsulta() throws Exception {
        // login devolve papel e token
        mvc.perform(post("/auth/login").contentType(MediaType.APPLICATION_JSON)
                        .content(json("{'email':'%s','password':'%s'}", personalEmail, PASSWORD)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.tokenType").value("Bearer"))
                .andExpect(jsonPath("$.user.role").value("PERSONAL"))
                .andExpect(jsonPath("$.user.passwordHash").doesNotExist());

        // personal cadastra e consulta aluno
        String studentEmail = newEmail("aluno");
        long studentId = createStudent(personal, "Ana Souza", studentEmail);
        call(get("/students"), personal).andExpect(status().isOk())
                .andExpect(jsonPath("$[?(@.id == " + studentId + ")].name").value("Ana Souza"));
        call(get("/students/" + studentId), personal).andExpect(status().isOk())
                .andExpect(jsonPath("$.email").value(studentEmail));

        // personal cadastra exercícios
        long agachamento = createExercise(personal, "Agachamento");
        long supino = createExercise(personal, "Supino");
        call(get("/exercises/" + supino), personal).andExpect(status().isOk())
                .andExpect(jsonPath("$.muscleGroup").value("Geral"));

        // monta treino: a ordem do array define a posição; descanso é opcional
        MvcResult created = call(post("/workouts").contentType(MediaType.APPLICATION_JSON).content(json("""
                        {'studentId': %d, 'name': 'Treino A', 'exercises': [
                          {'exerciseId': %d, 'sets': 4, 'repetitions': 10, 'restSeconds': 90},
                          {'exerciseId': %d, 'sets': 3, 'repetitions': 12}
                        ]}""", studentId, supino, agachamento)), personal)
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.studentId").value(studentId))
                .andExpect(jsonPath("$.studentName").value("Ana Souza"))
                .andExpect(jsonPath("$.exercises", hasSize(2)))
                .andExpect(jsonPath("$.exercises[0].position").value(1))
                .andExpect(jsonPath("$.exercises[0].name").value("Supino"))
                .andExpect(jsonPath("$.exercises[0].restSeconds").value(90))
                .andExpect(jsonPath("$.exercises[1].position").value(2))
                .andExpect(jsonPath("$.exercises[1].restSeconds").value(nullValue()))
                .andReturn();
        long workoutId = id(created);
        call(get("/workouts?studentId=" + studentId), personal).andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(1)))
                .andExpect(jsonPath("$[0].completionCount").value(0))
                .andExpect(jsonPath("$[0].lastCompletedAt").value(nullValue()));

        // aluno loga (email em maiúsculas: login não diferencia) e vê o treino
        String student = login(studentEmail.toUpperCase(), PASSWORD);
        call(get("/me/workouts"), student).andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(1)))
                .andExpect(jsonPath("$[0].id").value(workoutId));
        call(get("/me/workouts/" + workoutId), student).andExpect(status().isOk())
                .andExpect(jsonPath("$.exercises[0].name").value("Supino"))
                .andExpect(jsonPath("$.exercises[1].name").value("Agachamento"));

        // aluno conclui (sem enviar studentId: vem do token)
        call(completion(workoutId), student)
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.workoutId").value(workoutId))
                .andExpect(jsonPath("$.completedAt").exists());

        // personal consulta a conclusão
        call(get("/workouts/" + workoutId + "/sessions"), personal).andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(1)))
                .andExpect(jsonPath("$[0].workoutId").value(workoutId));

        // acompanhamento básico (STEP-21): resumo mostra total e última conclusão, para personal e aluno
        call(get("/students/" + studentId + "/workouts"), personal).andExpect(status().isOk())
                .andExpect(jsonPath("$[0].completionCount").value(1))
                .andExpect(jsonPath("$[0].lastCompletedAt").exists());
        call(get("/me/workouts"), student)
                .andExpect(jsonPath("$[0].completionCount").value(1));
    }

    // ================================================================ autenticação

    @Test
    void login_invalidoOuSemToken_retorna401() throws Exception {
        mvc.perform(post("/auth/login").contentType(MediaType.APPLICATION_JSON)
                        .content(json("{'email':'%s','password':'errada'}", personalEmail)))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.message").value("E-mail ou senha inválidos"));
        mvc.perform(post("/auth/login").contentType(MediaType.APPLICATION_JSON)
                        .content(json("{'email':'%s','password':'%s'}", newEmail("ninguem"), PASSWORD)))
                .andExpect(status().isUnauthorized());

        mvc.perform(get("/students")).andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.status").value(401));
        call(get("/students"), "token.invalido.qualquer").andExpect(status().isUnauthorized());
        call(get("/auth/me"), personal).andExpect(status().isOk())
                .andExpect(jsonPath("$.email").value(personalEmail));
    }

    @Test
    void papelErrado_retorna403() throws Exception {
        long studentId = createStudent(personal, "Bia", newEmail("bia"));
        String student = login(emailOfStudent(studentId), PASSWORD);

        call(get("/students"), student).andExpect(status().isForbidden());
        call(get("/exercises"), student).andExpect(status().isForbidden());
        call(post("/workouts").contentType(MediaType.APPLICATION_JSON).content("{}"), student)
                .andExpect(status().isForbidden());
        call(get("/me/workouts"), personal).andExpect(status().isForbidden());
    }

    // ================================================================ isolamento entre personais

    @Test
    void personalNaoAcessaDadosDeOutroPersonal() throws Exception {
        long studentOfA = createStudent(personal, "Carlos", newEmail("carlos"));
        long exerciseOfA = createExercise(personal, "Remada");
        long workoutOfA = createWorkout(personal, studentOfA, exerciseOfA);

        // leitura, edição e exclusão de recursos de A pelo personal B: tudo 404 (não vaza existência)
        call(get("/students/" + studentOfA), otherPersonal).andExpect(status().isNotFound());
        call(put("/students/" + studentOfA).contentType(MediaType.APPLICATION_JSON)
                .content(json("{'name':'Hack','email':'%s'}", newEmail("hack"))), otherPersonal)
                .andExpect(status().isNotFound());
        call(delete("/students/" + studentOfA), otherPersonal).andExpect(status().isNotFound());
        call(get("/exercises/" + exerciseOfA), otherPersonal).andExpect(status().isNotFound());
        call(delete("/exercises/" + exerciseOfA), otherPersonal).andExpect(status().isNotFound());
        call(get("/workouts/" + workoutOfA), otherPersonal).andExpect(status().isNotFound());
        call(get("/workouts/" + workoutOfA + "/sessions"), otherPersonal).andExpect(status().isNotFound());
        call(delete("/workouts/" + workoutOfA), otherPersonal).andExpect(status().isNotFound());

        // listagens de B não mostram nada de A
        call(get("/students"), otherPersonal).andExpect(jsonPath("$[?(@.id == " + studentOfA + ")]").isEmpty());
        call(get("/workouts?studentId=" + studentOfA), otherPersonal).andExpect(jsonPath("$", hasSize(0)));

        // B não consegue usar aluno nem exercício de A no treino dele (ids do cliente são conferidos)
        long studentOfB = createStudent(otherPersonal, "Duda", newEmail("duda"));
        long exerciseOfB = createExercise(otherPersonal, "Prancha");
        long workoutsBefore = countWorkouts();
        call(post("/workouts").contentType(MediaType.APPLICATION_JSON).content(workoutJson(studentOfA, exerciseOfB)), otherPersonal)
                .andExpect(status().isNotFound());
        call(post("/workouts").contentType(MediaType.APPLICATION_JSON).content(workoutJson(studentOfB, exerciseOfA)), otherPersonal)
                .andExpect(status().isNotFound());
        assertThat(countWorkouts()).as("nada gravado: treino e itens na mesma transação").isEqualTo(workoutsBefore);

        // recursos de A continuam intactos
        call(get("/students/" + studentOfA), personal).andExpect(status().isOk())
                .andExpect(jsonPath("$.name").value("Carlos"));
    }

    // ================================================================ isolamento entre alunos

    @Test
    void alunoNaoVeNemConcluiTreinoDeOutroAluno() throws Exception {
        long exercise = createExercise(personal, "Leg press");
        long student1 = createStudent(personal, "Eva", newEmail("eva"));
        long student2 = createStudent(personal, "Fábio", newEmail("fabio"));
        long workoutOf1 = createWorkout(personal, student1, exercise);
        String token2 = login(emailOfStudent(student2), PASSWORD);

        call(get("/me/workouts"), token2).andExpect(status().isOk()).andExpect(jsonPath("$", hasSize(0)));
        call(get("/me/workouts/" + workoutOf1), token2).andExpect(status().isNotFound());
        call(completion(workoutOf1), token2).andExpect(status().isNotFound());

        assertThat(countSessions(workoutOf1)).isZero();
    }

    // ================================================================ ids inexistentes

    @Test
    void idsInexistentes_retornam404() throws Exception {
        long exercise = createExercise(personal, "Stiff");
        long studentId = createStudent(personal, "Gil", newEmail("gil"));
        String student = login(emailOfStudent(studentId), PASSWORD);

        call(get("/students/" + MISSING_ID), personal).andExpect(status().isNotFound());
        call(get("/exercises/" + MISSING_ID), personal).andExpect(status().isNotFound());
        call(put("/exercises/" + MISSING_ID).contentType(MediaType.APPLICATION_JSON).content(json("{'name':'X'}")), personal)
                .andExpect(status().isNotFound());
        call(get("/workouts/" + MISSING_ID), personal).andExpect(status().isNotFound());
        call(get("/workouts/" + MISSING_ID + "/sessions"), personal).andExpect(status().isNotFound());
        call(post("/workouts").contentType(MediaType.APPLICATION_JSON).content(workoutJson(MISSING_ID, exercise)), personal)
                .andExpect(status().isNotFound());
        call(post("/workouts").contentType(MediaType.APPLICATION_JSON).content(workoutJson(studentId, MISSING_ID)), personal)
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.message").value("Exercício não encontrado(a) com id " + MISSING_ID));
        call(get("/me/workouts/" + MISSING_ID), student).andExpect(status().isNotFound());
        call(completion(MISSING_ID), student).andExpect(status().isNotFound());
        call(get("/workouts/abc"), personal).andExpect(status().isBadRequest());
    }

    // ================================================================ validação e unicidade

    @Test
    void dadosInvalidos_retornam400ComCampos() throws Exception {
        long studentId = createStudent(personal, "Hugo", newEmail("hugo"));
        long exercise = createExercise(personal, "Crucifixo");

        call(post("/students").contentType(MediaType.APPLICATION_JSON)
                .content(json("{'name':'Sem Senha','email':'%s'}", newEmail("semsenha"))), personal)
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.fieldErrors.password").exists());

        call(post("/workouts").contentType(MediaType.APPLICATION_JSON).content(json("""
                {'studentId': %d, 'name': 'X', 'exercises': [
                  {'exerciseId': %d, 'sets': 0, 'repetitions': 10, 'restSeconds': -1}]}""", studentId, exercise)), personal)
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.fieldErrors['exercises[0].sets']").exists())
                .andExpect(jsonPath("$.fieldErrors['exercises[0].restSeconds']").exists());

        call(post("/workouts").contentType(MediaType.APPLICATION_JSON)
                .content(json("{'studentId': %d, 'name': 'Vazio', 'exercises': []}", studentId)), personal)
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.fieldErrors.exercises").exists());
    }

    @Test
    void emailDeAluno_unicoEntreTodosOsUsuarios_semDiferenciarMaiusculas() throws Exception {
        String email = newEmail("iris");
        createStudent(personal, "Iris", email);

        // mesmo email em maiúsculas, por outro personal, e o email de um personal: 409
        call(post("/students").contentType(MediaType.APPLICATION_JSON)
                .content(studentJson("Iris 2", email.toUpperCase())), otherPersonal)
                .andExpect(status().isConflict());
        call(post("/students").contentType(MediaType.APPLICATION_JSON)
                .content(studentJson("Iris 3", personalEmail)), personal)
                .andExpect(status().isConflict());
    }

    // ================================================================ desativação preserva histórico

    @Test
    void desativarTreino_alunoPerdeAcesso_personalMantemHistorico() throws Exception {
        long exercise = createExercise(personal, "Barra fixa");
        long studentId = createStudent(personal, "João", newEmail("joao"));
        long workoutId = createWorkout(personal, studentId, exercise);
        String student = login(emailOfStudent(studentId), PASSWORD);
        call(completion(workoutId), student).andExpect(status().isCreated());

        call(delete("/workouts/" + workoutId), personal).andExpect(status().isNoContent());

        call(get("/me/workouts"), student).andExpect(jsonPath("$", hasSize(0)));
        call(get("/me/workouts/" + workoutId), student).andExpect(status().isNotFound());
        call(completion(workoutId), student).andExpect(status().isNotFound());
        call(get("/workouts"), personal).andExpect(jsonPath("$[?(@.id == " + workoutId + ")]").isEmpty());
        call(get("/workouts/" + workoutId), personal).andExpect(status().isOk())
                .andExpect(jsonPath("$.active").value(false));
        call(get("/workouts/" + workoutId + "/sessions"), personal).andExpect(jsonPath("$", hasSize(1)));
    }

    @Test
    void desativarExercicio_continuaNosTreinosAntigos_masNaoEntraEmNovos() throws Exception {
        long exercise = createExercise(personal, "Rosca");
        long studentId = createStudent(personal, "Karla", newEmail("karla"));
        long workoutId = createWorkout(personal, studentId, exercise);

        call(delete("/exercises/" + exercise), personal).andExpect(status().isNoContent());

        call(get("/exercises/" + exercise), personal).andExpect(status().isNotFound());
        call(get("/workouts/" + workoutId), personal).andExpect(status().isOk())
                .andExpect(jsonPath("$.exercises[0].name").value("Rosca"));
        call(post("/workouts").contentType(MediaType.APPLICATION_JSON).content(workoutJson(studentId, exercise)), personal)
                .andExpect(status().isNotFound());
    }

    @Test
    void desativarAluno_perdeLoginETokenAtual_historicoFicaNoBanco() throws Exception {
        long exercise = createExercise(personal, "Elevação");
        String email = newEmail("lara");
        long studentId = createStudent(personal, "Lara", email);
        long workoutId = createWorkout(personal, studentId, exercise);
        String student = login(email, PASSWORD);
        call(completion(workoutId), student).andExpect(status().isCreated());

        call(delete("/students/" + studentId), personal).andExpect(status().isNoContent());

        call(get("/students/" + studentId), personal).andExpect(status().isNotFound());
        call(get("/me/workouts"), student).andExpect(status().isUnauthorized()); // token ainda não expirou, mas foi barrado
        mvc.perform(post("/auth/login").contentType(MediaType.APPLICATION_JSON)
                        .content(json("{'email':'%s','password':'%s'}", email, PASSWORD)))
                .andExpect(status().isUnauthorized());
        call(get("/workouts/" + workoutId + "/sessions"), personal).andExpect(jsonPath("$", hasSize(1)));
    }

    @Test
    void personalRedefineSenhaDoAluno() throws Exception {
        String email = newEmail("mia");
        long studentId = createStudent(personal, "Mia", email);

        call(put("/students/" + studentId).contentType(MediaType.APPLICATION_JSON)
                .content(json("{'name':'Mia Lima','email':'%s','password':'nova-senha-456'}", email)), personal)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.name").value("Mia Lima"));

        login(email, "nova-senha-456");
        mvc.perform(post("/auth/login").contentType(MediaType.APPLICATION_JSON)
                        .content(json("{'email':'%s','password':'%s'}", email, PASSWORD)))
                .andExpect(status().isUnauthorized());
    }

    // ================================================================ helpers

    private ResultActions call(MockHttpServletRequestBuilder request, String token) throws Exception {
        return mvc.perform(request.header(HttpHeaders.AUTHORIZATION, "Bearer " + token));
    }

    /** POST de conclusão com uma chave de idempotência nova (uma "intenção" de concluir). */
    private static MockHttpServletRequestBuilder completion(long workoutId) {
        return post("/me/workouts/" + workoutId + "/sessions")
                .header("Idempotency-Key", UUID.randomUUID().toString());
    }

    private String login(String email, String password) throws Exception {
        MvcResult result = mvc.perform(post("/auth/login").contentType(MediaType.APPLICATION_JSON)
                        .content(json("{'email':'%s','password':'%s'}", email, password)))
                .andExpect(status().isOk())
                .andReturn();
        return JsonPath.read(result.getResponse().getContentAsString(), "$.token");
    }

    private long createStudent(String token, String name, String email) throws Exception {
        return id(call(post("/students").contentType(MediaType.APPLICATION_JSON).content(studentJson(name, email)), token)
                .andExpect(status().isCreated()).andReturn());
    }

    private long createExercise(String token, String name) throws Exception {
        return id(call(post("/exercises").contentType(MediaType.APPLICATION_JSON)
                .content(json("{'name':'%s','muscleGroup':'Geral'}", name)), token)
                .andExpect(status().isCreated()).andReturn());
    }

    private long createWorkout(String token, long studentId, long exerciseId) throws Exception {
        return id(call(post("/workouts").contentType(MediaType.APPLICATION_JSON).content(workoutJson(studentId, exerciseId)), token)
                .andExpect(status().isCreated()).andReturn());
    }

    private String emailOfStudent(long studentId) {
        return jdbc.queryForObject("SELECT u.email FROM students s JOIN users u ON u.id = s.user_id WHERE s.id = ?",
                String.class, studentId);
    }

    private long countWorkouts() {
        return jdbc.queryForObject("SELECT COUNT(*) FROM workouts", Long.class);
    }

    private long countSessions(long workoutId) {
        return jdbc.queryForObject("SELECT COUNT(*) FROM workout_sessions WHERE workout_id = ?", Long.class, workoutId);
    }

    private static String studentJson(String name, String email) {
        return json("{'name':'%s','email':'%s','password':'%s'}", name, email, PASSWORD);
    }

    private static String workoutJson(long studentId, long exerciseId) {
        return json("{'studentId': %d, 'name': 'Treino', 'exercises': [{'exerciseId': %d, 'sets': 3, 'repetitions': 10}]}",
                studentId, exerciseId);
    }

    private static long id(MvcResult result) throws Exception {
        return ((Number) JsonPath.read(result.getResponse().getContentAsString(), "$.id")).longValue();
    }

    /** JSON com aspas simples para legibilidade nos testes. */
    private static String json(String template, Object... args) {
        return String.format(template, args).replace('\'', '"');
    }

    private static String newEmail(String prefix) {
        return prefix + "-" + UUID.randomUUID().toString().substring(0, 8) + "@test.dev";
    }
}

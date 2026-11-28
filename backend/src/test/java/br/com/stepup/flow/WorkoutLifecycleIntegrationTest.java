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
import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.hasSize;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * v0.1.7 — edição, arquivamento, restauração e exclusão de treinos, só pela API HTTP
 * (segurança real, PostgreSQL real). Regra central: nenhuma operação apaga ou muda o
 * significado de conclusões já registradas.
 */
@IntegrationTest
class WorkoutLifecycleIntegrationTest {

    private static final String PASSWORD = "senha-forte-123";

    @Autowired MockMvc mvc;
    @Autowired UserRepository users;
    @Autowired PasswordEncoder passwordEncoder;
    @Autowired JdbcTemplate jdbc;

    private String personal;
    private String otherPersonal;
    private long studentId;
    private String student;
    private long squat;
    private long row;
    private long plank;

    @BeforeEach
    void setUp() throws Exception {
        String personalEmail = newEmail("personal");
        users.save(new User("Personal A", personalEmail, passwordEncoder.encode(PASSWORD), Role.PERSONAL));
        String otherEmail = newEmail("outro");
        users.save(new User("Personal B", otherEmail, passwordEncoder.encode(PASSWORD), Role.PERSONAL));
        personal = login(personalEmail, PASSWORD);
        otherPersonal = login(otherEmail, PASSWORD);

        String studentEmail = newEmail("aluna");
        studentId = id(call(post("/students").contentType(MediaType.APPLICATION_JSON)
                .content(json("{'name':'Mariana Costa','email':'%s','password':'%s'}", studentEmail, PASSWORD)), personal)
                .andExpect(status().isCreated()).andReturn());
        student = login(studentEmail, PASSWORD);

        squat = createExercise(personal, "Agachamento livre");
        row = createExercise(personal, "Remada curvada");
        plank = createExercise(personal, "Prancha abdominal");
    }

    // ================================================================ edição

    @Test
    void editarTreinoSemConclusao_mudaNomeEstruturaEOrdem_persistido() throws Exception {
        long workoutId = createWorkout(squat, row);

        call(put("/workouts/" + workoutId).contentType(MediaType.APPLICATION_JSON).content(json(
                "{'name':'  Treino B editado ','exercises':[" +
                        "{'exerciseId':%d,'sets':4,'repetitions':8,'restSeconds':90}," +
                        "{'exerciseId':%d,'sets':3,'repetitions':12}," +
                        "{'exerciseId':%d,'sets':3,'repetitions':30,'restSeconds':45}]}", row, squat, plank)), personal)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.name").value("Treino B editado"))
                .andExpect(jsonPath("$.studentId").value(studentId));

        call(get("/workouts/" + workoutId), personal)
                .andExpect(jsonPath("$.exercises", hasSize(3)))
                .andExpect(jsonPath("$.exercises[0].exerciseId").value(row))
                .andExpect(jsonPath("$.exercises[0].position").value(1))
                .andExpect(jsonPath("$.exercises[0].restSeconds").value(90))
                .andExpect(jsonPath("$.exercises[1].exerciseId").value(squat))
                .andExpect(jsonPath("$.exercises[1].restSeconds").doesNotExist())
                .andExpect(jsonPath("$.exercises[2].exerciseId").value(plank));
        // O aluno vê a versão editada.
        call(get("/me/workouts/" + workoutId), student).andExpect(jsonPath("$.name").value("Treino B editado"));
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM workout_exercises WHERE workout_id = ?", Long.class, workoutId)).isEqualTo(3);
    }

    @Test
    void editarTreino_dadosInvalidos_400_semAlterarNada() throws Exception {
        long workoutId = createWorkout(squat);
        call(put("/workouts/" + workoutId).contentType(MediaType.APPLICATION_JSON)
                .content(json("{'name':'','exercises':[]}")), personal)
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.fieldErrors.name").exists())
                .andExpect(jsonPath("$.fieldErrors.exercises").exists());
        call(put("/workouts/" + workoutId).contentType(MediaType.APPLICATION_JSON)
                .content(json("{'name':'X','exercises':[{'exerciseId':%d,'sets':0,'repetitions':10}]}", squat)), personal)
                .andExpect(status().isBadRequest());
        call(get("/workouts/" + workoutId), personal)
                .andExpect(jsonPath("$.name").value("Treino"))
                .andExpect(jsonPath("$.exercises", hasSize(1)));
    }

    @Test
    void editarTreino_semAutorizacao_ouComExercicioDeOutroPersonal_negado() throws Exception {
        long workoutId = createWorkout(squat);
        String body = json("{'name':'Invasão','exercises':[{'exerciseId':%d,'sets':3,'repetitions':10}]}", squat);

        call(put("/workouts/" + workoutId).contentType(MediaType.APPLICATION_JSON).content(body), otherPersonal)
                .andExpect(status().isNotFound());
        call(put("/workouts/" + workoutId).contentType(MediaType.APPLICATION_JSON).content(body), student)
                .andExpect(status().isForbidden());
        mvc.perform(put("/workouts/" + workoutId).contentType(MediaType.APPLICATION_JSON).content(body))
                .andExpect(status().isUnauthorized());

        long foreign = createExercise(otherPersonal, "Exercício de outro personal");
        call(put("/workouts/" + workoutId).contentType(MediaType.APPLICATION_JSON)
                .content(json("{'name':'X','exercises':[{'exerciseId':%d,'sets':3,'repetitions':10}]}", foreign)), personal)
                .andExpect(status().isNotFound());

        call(get("/workouts/" + workoutId), personal).andExpect(jsonPath("$.name").value("Treino"));
    }

    @Test
    void treinoConcluido_aceitaSoNome_estruturaBloqueada_historicoIntacto() throws Exception {
        long workoutId = createWorkout(squat, row);
        call(completion(workoutId), student).andExpect(status().isCreated());

        // Estrutura diferente → 409, nada muda.
        call(put("/workouts/" + workoutId).contentType(MediaType.APPLICATION_JSON).content(json(
                "{'name':'Outro nome','exercises':[{'exerciseId':%d,'sets':5,'repetitions':5}]}", squat)), personal)
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.message").value(containsString("só o nome pode ser alterado")));
        call(get("/workouts/" + workoutId), personal)
                .andExpect(jsonPath("$.name").value("Treino"))
                .andExpect(jsonPath("$.exercises", hasSize(2)));

        // Mesma estrutura, nome novo → 200.
        call(put("/workouts/" + workoutId).contentType(MediaType.APPLICATION_JSON).content(json(
                "{'name':'Treino A - Inferiores','exercises':[" +
                        "{'exerciseId':%d,'sets':3,'repetitions':10},{'exerciseId':%d,'sets':3,'repetitions':10}]}", squat, row)), personal)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.name").value("Treino A - Inferiores"));

        call(get("/workouts/" + workoutId + "/sessions"), personal).andExpect(jsonPath("$", hasSize(1)));
        assertThat(countSessions(workoutId)).isEqualTo(1);
    }

    @Test
    void editar_mantemExercicioDesativadoQueJaEstava_masNaoAceitaDesativadoNovo() throws Exception {
        long workoutId = createWorkout(squat);
        call(delete("/exercises/" + squat), personal).andExpect(status().isNoContent());
        call(delete("/exercises/" + row), personal).andExpect(status().isNoContent());

        // Agachamento (desativado, já estava) continua; prancha (ativa) entra.
        call(put("/workouts/" + workoutId).contentType(MediaType.APPLICATION_JSON).content(json(
                "{'name':'Treino','exercises':[{'exerciseId':%d,'sets':3,'repetitions':10},{'exerciseId':%d,'sets':3,'repetitions':30}]}",
                squat, plank)), personal)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.exercises", hasSize(2)));

        // Remada (desativada, não estava) não entra.
        call(put("/workouts/" + workoutId).contentType(MediaType.APPLICATION_JSON).content(json(
                "{'name':'Treino','exercises':[{'exerciseId':%d,'sets':3,'repetitions':10}]}", row)), personal)
                .andExpect(status().isNotFound());
    }

    // ================================================================ arquivamento

    @Test
    void arquivar_someParaAluno_personalConsulta_conclusoesFicam_eRestaurar() throws Exception {
        long workoutId = createWorkout(squat);
        call(completion(workoutId), student).andExpect(status().isCreated());

        call(post("/workouts/" + workoutId + "/archive"), personal).andExpect(status().isNoContent());
        call(post("/workouts/" + workoutId + "/archive"), personal).andExpect(status().isNoContent()); // idempotente

        call(get("/me/workouts"), student).andExpect(jsonPath("$", hasSize(0)));
        call(get("/me/workouts/" + workoutId), student).andExpect(status().isNotFound());
        call(completion(workoutId), student).andExpect(status().isNotFound());
        call(get("/workouts"), personal).andExpect(jsonPath("$[?(@.id == " + workoutId + ")]").isEmpty());
        call(get("/workouts?status=archived"), personal)
                .andExpect(jsonPath("$[?(@.id == " + workoutId + ")].active").value(false))
                .andExpect(jsonPath("$[?(@.id == " + workoutId + ")].completionCount").value(1));
        call(get("/workouts/" + workoutId), personal).andExpect(jsonPath("$.active").value(false));
        call(get("/workouts/" + workoutId + "/sessions"), personal).andExpect(jsonPath("$", hasSize(1)));

        call(post("/workouts/" + workoutId + "/restore"), personal)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.active").value(true));
        call(get("/me/workouts"), student).andExpect(jsonPath("$", hasSize(1)));
        call(get("/workouts?status=archived"), personal).andExpect(jsonPath("$[?(@.id == " + workoutId + ")]").isEmpty());
        assertThat(countSessions(workoutId)).isEqualTo(1);
    }

    @Test
    void restaurar_comAlunoDesativado_409_eOutroPersonal_404() throws Exception {
        long workoutId = createWorkout(squat);
        call(post("/workouts/" + workoutId + "/archive"), otherPersonal).andExpect(status().isNotFound());
        call(post("/workouts/" + workoutId + "/archive"), personal).andExpect(status().isNoContent());
        call(post("/workouts/" + workoutId + "/restore"), otherPersonal).andExpect(status().isNotFound());

        call(delete("/students/" + studentId), personal).andExpect(status().isNoContent());
        call(post("/workouts/" + workoutId + "/restore"), personal).andExpect(status().isConflict());
        call(get("/workouts/" + workoutId), personal).andExpect(jsonPath("$.active").value(false));
    }

    @Test
    void listar_statusInvalido_400() throws Exception {
        call(get("/workouts?status=deleted"), personal).andExpect(status().isBadRequest());
    }

    // ================================================================ exclusão

    @Test
    void excluirTreinoSemConclusao_removeTreinoEItens() throws Exception {
        long workoutId = createWorkout(squat, row);

        call(delete("/workouts/" + workoutId + "/permanent"), otherPersonal).andExpect(status().isNotFound());
        call(delete("/workouts/" + workoutId + "/permanent"), student).andExpect(status().isForbidden());

        call(delete("/workouts/" + workoutId + "/permanent"), personal).andExpect(status().isNoContent());
        call(get("/workouts/" + workoutId), personal).andExpect(status().isNotFound());
        call(get("/me/workouts/" + workoutId), student).andExpect(status().isNotFound());
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM workout_exercises WHERE workout_id = ?", Long.class, workoutId)).isZero();
        // Os exercícios da biblioteca não são afetados.
        call(get("/exercises/" + squat), personal).andExpect(status().isOk());
    }

    @Test
    void excluirTreinoComConclusao_409_nadaEApagado() throws Exception {
        long workoutId = createWorkout(squat);
        call(completion(workoutId), student).andExpect(status().isCreated());
        call(completion(workoutId), student).andExpect(status().isCreated());

        call(delete("/workouts/" + workoutId + "/permanent"), personal)
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.message").value(containsString("2 conclusões registradas")));

        call(get("/workouts/" + workoutId), personal).andExpect(status().isOk()).andExpect(jsonPath("$.active").value(true));
        assertThat(countSessions(workoutId)).isEqualTo(2);
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM workout_exercises WHERE workout_id = ?", Long.class, workoutId)).isEqualTo(1);

        // Mesmo arquivado, continua protegido.
        call(post("/workouts/" + workoutId + "/archive"), personal).andExpect(status().isNoContent());
        call(delete("/workouts/" + workoutId + "/permanent"), personal).andExpect(status().isConflict());
        assertThat(countSessions(workoutId)).isEqualTo(2);
    }

    // ================================================================ helpers

    private long createWorkout(long... exerciseIds) throws Exception {
        StringBuilder items = new StringBuilder();
        for (long exerciseId : exerciseIds) {
            if (!items.isEmpty()) items.append(',');
            items.append(json("{'exerciseId':%d,'sets':3,'repetitions':10}", exerciseId));
        }
        return id(call(post("/workouts").contentType(MediaType.APPLICATION_JSON)
                .content(json("{'studentId':%d,'name':'Treino','exercises':[", studentId) + items + "]}"), personal)
                .andExpect(status().isCreated()).andReturn());
    }

    private ResultActions call(MockHttpServletRequestBuilder request, String token) throws Exception {
        return mvc.perform(request.header(HttpHeaders.AUTHORIZATION, "Bearer " + token));
    }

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

    private long createExercise(String token, String name) throws Exception {
        return id(call(post("/exercises").contentType(MediaType.APPLICATION_JSON)
                .content(json("{'name':'%s','muscleGroup':'Geral'}", name)), token)
                .andExpect(status().isCreated()).andReturn());
    }

    private long countSessions(long workoutId) {
        return jdbc.queryForObject("SELECT COUNT(*) FROM workout_sessions WHERE workout_id = ?", Long.class, workoutId);
    }

    private static long id(MvcResult result) throws Exception {
        return ((Number) JsonPath.read(result.getResponse().getContentAsString(), "$.id")).longValue();
    }

    private static String json(String template, Object... args) {
        return String.format(template, args).replace('\'', '"');
    }

    private static String newEmail(String prefix) {
        return prefix + "-" + UUID.randomUUID().toString().substring(0, 8) + "@test.dev";
    }
}

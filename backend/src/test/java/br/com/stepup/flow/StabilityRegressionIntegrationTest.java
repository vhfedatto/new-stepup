package br.com.stepup.flow;

import br.com.stepup.support.Api;
import br.com.stepup.support.IntegrationTest;
import br.com.stepup.user.UserRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.web.servlet.MockMvc;

import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;

import static br.com.stepup.support.Api.PASSWORD;
import static br.com.stepup.support.Api.id;
import static br.com.stepup.support.Api.json;
import static br.com.stepup.support.Api.withKey;
import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.hasItem;
import static org.hamcrest.Matchers.hasSize;
import static org.hamcrest.Matchers.not;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * v0.1.10 — regressões dos defeitos encontrados na auditoria de estabilidade (cada teste reproduz um defeito
 * antes da correção) e lacunas de autorização/concorrência que não tinham cobertura.
 */
@IntegrationTest
class StabilityRegressionIntegrationTest {

    @Autowired MockMvc mvc;
    @Autowired UserRepository users;
    @Autowired PasswordEncoder encoder;
    @Autowired JdbcTemplate jdbc;

    private Api api;
    private String personal;

    @BeforeEach
    void setUp() throws Exception {
        api = new Api(mvc, users, encoder);
        personal = api.newPersonal("Personal Estabilidade");
    }

    /**
     * Defeito: depois de remover um aluno, os treinos ativos dele continuavam em GET /workouts (painel conta
     * "treinos ativos" e "conclusões recentes" de quem não é mais aluno), embora o aluno já não os visse.
     */
    @Test
    void alunoRemovido_treinosSaemDasListasAtivas_historicoContinuaConsultavel() throws Exception {
        Api.Created kept = api.createStudent(personal, "Aluna Mantida", null);
        Api.Created removed = api.createStudent(personal, "Aluno Removido", null);
        long exercise = api.createExercise(personal, "Agachamento livre");
        long keptWorkout = api.createWorkout(personal, kept.linkId(), "Treino A", new long[][]{{exercise, 3, 10}});
        long removedWorkout = api.createWorkout(personal, removed.linkId(), "Treino B", new long[][]{{exercise, 3, 10}});
        String removedToken = api.login(removed.email());
        api.call(withKey(post("/me/workouts/" + removedWorkout + "/sessions"), UUID.randomUUID()), removedToken)
                .andExpect(status().isCreated());

        api.call(delete("/students/" + removed.linkId()), personal).andExpect(status().isNoContent());

        api.call(get("/workouts"), personal).andExpect(status().isOk())
                .andExpect(jsonPath("$[*].id", hasItem((int) keptWorkout)))
                .andExpect(jsonPath("$[*].id", not(hasItem((int) removedWorkout))));
        api.call(get("/workouts").param("studentId", String.valueOf(removed.linkId())), personal)
                .andExpect(status().isOk()).andExpect(jsonPath("$", hasSize(0)));
        // Nada foi apagado: o personal ainda consulta o treino e a conclusão pelo id.
        api.call(get("/workouts/" + removedWorkout), personal).andExpect(status().isOk());
        api.call(get("/workouts/" + removedWorkout + "/sessions"), personal).andExpect(jsonPath("$", hasSize(1)));
        assertThat(jdbc.queryForObject("SELECT active FROM workouts WHERE id = ?", Boolean.class, removedWorkout)).isTrue();
        // Vínculo encerrado: ficha, medidas e evolução do ex-aluno não respondem mais para o personal.
        api.call(get("/students/" + removed.linkId() + "/profile"), personal).andExpect(status().isNotFound());
        api.call(get("/students/" + removed.linkId() + "/measurements"), personal).andExpect(status().isNotFound());
        api.call(get("/students/" + removed.linkId() + "/evolution"), personal).andExpect(status().isNotFound());
    }

    /**
     * Defeito: conta criada pelo personal A, que continuou ativa por ter vínculo com o personal B. Se A remove
     * o vínculo e depois volta por solicitação aceita, o vínculo reativado seguia como CREATED e A voltava a
     * poder trocar nome, e-mail e SENHA da conta que agora é só do aluno.
     */
    @Test
    void revinculoPorSolicitacao_naoDevolveAoPersonalOControleDaConta() throws Exception {
        String otherPersonal = api.newPersonal("Personal B");
        Api.Created student = api.createStudent(personal, "Camila Rodrigues", null);
        String studentToken = api.login(student.email());
        acceptRequest(otherPersonal, student.username(), studentToken);

        api.call(delete("/students/" + student.linkId()), personal).andExpect(status().isNoContent());
        api.login(student.email()); // continua ativa: tem o vínculo com B

        long relinked = acceptRequest(personal, student.username(), studentToken);
        assertThat(relinked).as("reativa o mesmo vínculo (histórico)").isNotNull();
        api.call(get("/students"), personal).andExpect(jsonPath("$[*].id", hasItem((int) student.linkId())));

        api.send(put("/students/" + student.linkId()), personal,
                        json("{'name':'Outro Nome','email':'%s','password':'senha-trocada-999'}", student.email()))
                .andExpect(status().isForbidden());
        api.login(student.email()); // senha original continua valendo
        assertThat(jdbc.queryForObject("SELECT u.name FROM users u JOIN students s ON s.user_id = u.id WHERE s.id = ?",
                String.class, student.linkId())).isEqualTo("Camila Rodrigues");
        // Reativado por solicitação: sem permissão sobre a ficha até o aluno conceder.
        api.call(get("/students/" + student.linkId() + "/measurements"), personal).andExpect(status().isForbidden());

        // Encerrar os dois vínculos não desativa a conta (pertence ao aluno).
        api.call(delete("/students/" + student.linkId()), personal).andExpect(status().isNoContent());
        api.call(get("/me/links"), studentToken).andExpect(jsonPath("$", hasSize(1)));
    }

    /** Duas solicitações simultâneas para o mesmo aluno: uma é criada, a outra recebe 409; só uma fica pendente. */
    @Test
    void solicitacoesDeVinculoSimultaneas_geramUmaSoPendente() throws Exception {
        String other = api.newPersonal("Personal C");
        Api.Created student = api.createStudent(other, "Rafael Almeida", null);
        String body = json("{'username':'%s'}", student.username());

        ExecutorService pool = Executors.newFixedThreadPool(2);
        CountDownLatch start = new CountDownLatch(1);
        List<Future<Integer>> results = new ArrayList<>();
        for (int i = 0; i < 2; i++) {
            results.add(pool.submit(() -> {
                start.await();
                return api.send(post("/link-requests"), personal, body).andReturn().getResponse().getStatus();
            }));
        }
        start.countDown();
        List<Integer> statuses = new ArrayList<>();
        for (Future<Integer> result : results) statuses.add(result.get());
        pool.shutdown();

        assertThat(statuses).containsExactlyInAnyOrder(201, 409);
        assertThat(jdbc.queryForObject("""
                SELECT count(*) FROM link_requests r JOIN users u ON u.id = r.student_user_id
                WHERE u.username = ? AND r.status = 'PENDING'""", Integer.class, student.username())).isEqualTo(1);
    }

    /** Troca de id na URL: um aluno não lê nem altera as permissões do vínculo de outro aluno. */
    @Test
    void alunoNaoAlteraPermissoesDoVinculoDeOutroAluno() throws Exception {
        Api.Created owner = api.createStudent(personal, "Beatriz Fernandes", null);
        Api.Created intruder = api.createStudent(personal, "Pedro Henrique Lima", null);
        String intruderToken = api.login(intruder.email());

        api.send(put("/me/links/" + owner.linkId() + "/permissions"), intruderToken,
                        "{\"canViewMeasurements\":false,\"canEditMeasurements\":false}")
                .andExpect(status().isNotFound());
        assertThat(jdbc.queryForObject("SELECT can_view_measurements FROM students WHERE id = ?", Boolean.class, owner.linkId()))
                .isTrue();
        // Rotas do personal continuam fechadas para o aluno, mesmo com o id certo.
        api.call(get("/students/" + owner.linkId() + "/profile"), intruderToken).andExpect(status().isForbidden());
        api.send(post("/students/" + owner.linkId() + "/measurements").header("Idempotency-Key", UUID.randomUUID().toString()),
                intruderToken, "{\"weightKg\":70}").andExpect(status().isForbidden());
        // Sem token: 401.
        mvc.perform(get("/me/profile").contentType(MediaType.APPLICATION_JSON)).andExpect(status().isUnauthorized());
    }

    /** Personal envia a solicitação por @username e o aluno aceita; devolve o id do vínculo aceito. */
    private long acceptRequest(String personalToken, String username, String studentToken) throws Exception {
        long requestId = id(api.send(post("/link-requests"), personalToken, json("{'username':'%s'}", username))
                .andExpect(status().isCreated()).andReturn());
        return id(api.call(post("/me/link-requests/" + requestId + "/accept"), studentToken)
                .andExpect(status().isOk()).andReturn());
    }
}

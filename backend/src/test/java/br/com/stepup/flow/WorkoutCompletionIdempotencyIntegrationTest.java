package br.com.stepup.flow;

import br.com.stepup.support.IntegrationTest;
import br.com.stepup.user.Role;
import br.com.stepup.user.User;
import br.com.stepup.user.UserRepository;
import br.com.stepup.workout.StudentWorkoutService;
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

import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.hasSize;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Plano S3-F01: "aluno conclui e recebe confirmação sem duplicação acidental".
 * Mesma chave (Idempotency-Key) = mesma conclusão, inclusive com requisições simultâneas.
 * Chave nova = nova conclusão legítima do mesmo treino.
 */
@IntegrationTest
class WorkoutCompletionIdempotencyIntegrationTest {

    private static final String PASSWORD = "senha-forte-123";
    private static final int PARALLEL = 12;

    @Autowired MockMvc mvc;
    @Autowired UserRepository users;
    @Autowired PasswordEncoder passwordEncoder;
    @Autowired JdbcTemplate jdbc;
    @Autowired StudentWorkoutService studentWorkouts;

    private String personal;
    private String student;
    private long studentUserId;
    private long workoutId;

    @BeforeEach
    void setUp() throws Exception {
        String personalEmail = "p-" + UUID.randomUUID() + "@test.dev";
        users.save(new User("Personal", personalEmail, passwordEncoder.encode(PASSWORD), Role.PERSONAL));
        personal = login(personalEmail);

        String studentEmail = "s-" + UUID.randomUUID() + "@test.dev";
        long studentId = id(mvc.perform(post("/students").header(HttpHeaders.AUTHORIZATION, "Bearer " + personal)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"name\":\"Aluno\",\"email\":\"%s\",\"password\":\"%s\"}".formatted(studentEmail, PASSWORD)))
                .andExpect(status().isCreated()).andReturn());
        long exerciseId = id(mvc.perform(post("/exercises").header(HttpHeaders.AUTHORIZATION, "Bearer " + personal)
                        .contentType(MediaType.APPLICATION_JSON).content("{\"name\":\"Remada\"}"))
                .andExpect(status().isCreated()).andReturn());
        workoutId = id(mvc.perform(post("/workouts").header(HttpHeaders.AUTHORIZATION, "Bearer " + personal)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"studentId\":%d,\"name\":\"T\",\"exercises\":[{\"exerciseId\":%d,\"sets\":3,\"repetitions\":10}]}"
                                .formatted(studentId, exerciseId)))
                .andExpect(status().isCreated()).andReturn());

        student = login(studentEmail);
        studentUserId = jdbc.queryForObject("SELECT id FROM users WHERE email = ?", Long.class, studentEmail);
    }

    @Test
    void mesmaChaveRepetida_devolveAMesmaConclusaoSemCriarOutra() throws Exception {
        String key = UUID.randomUUID().toString();

        MvcResult first = complete(key).andExpect(status().isCreated())
                .andExpect(header().doesNotExist("Idempotent-Replayed")).andReturn();
        MvcResult retry = complete(key).andExpect(status().isOk())
                .andExpect(header().string("Idempotent-Replayed", "true")).andReturn();

        assertThat(retry.getResponse().getContentAsString()).isEqualTo(first.getResponse().getContentAsString());
        assertThat(sessionCount()).isEqualTo(1);
    }

    @Test
    void chavesDiferentes_saoConclusoesLegitimasDistintas() throws Exception {
        complete(UUID.randomUUID().toString()).andExpect(status().isCreated());
        complete(UUID.randomUUID().toString()).andExpect(status().isCreated());

        assertThat(sessionCount()).isEqualTo(2);
        mvc.perform(get("/workouts/" + workoutId + "/sessions").header(HttpHeaders.AUTHORIZATION, "Bearer " + personal))
                .andExpect(jsonPath("$", hasSize(2)));
    }

    @Test
    void semChaveOuChaveInvalida_retorna400ENaoGrava() throws Exception {
        mvc.perform(post("/me/workouts/" + workoutId + "/sessions").header(HttpHeaders.AUTHORIZATION, "Bearer " + student))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message").value("Header 'Idempotency-Key' é obrigatório"));
        complete("nao-e-uuid").andExpect(status().isBadRequest());

        assertThat(sessionCount()).isZero();
    }

    @Test
    void requisicoesSimultaneasComAMesmaChave_geramUmaUnicaConclusao() throws Exception {
        UUID key = UUID.randomUUID();

        List<StudentWorkoutService.Completion> results =
                runConcurrently(() -> studentWorkouts.complete(studentUserId, workoutId, key));

        assertThat(results).extracting(r -> r.session().id()).containsOnly(results.get(0).session().id());
        assertThat(results).filteredOn(StudentWorkoutService.Completion::created).hasSize(1);
        assertThat(sessionCount()).isEqualTo(1);
    }

    @Test
    void requisicoesHttpSimultaneasComAMesmaChave_umaCriaEAsDemaisRepetem() throws Exception {
        String key = UUID.randomUUID().toString();

        List<Integer> statuses = runConcurrently(() -> complete(key).andReturn().getResponse().getStatus());

        assertThat(statuses).containsOnly(201, 200);
        assertThat(statuses).filteredOn(s -> s == 201).hasSize(1);
        assertThat(sessionCount()).isEqualTo(1);
    }

    @Test
    void requisicoesSimultaneasComChavesDiferentes_naoSaoDeduplicadas() throws Exception {
        List<StudentWorkoutService.Completion> results =
                runConcurrently(() -> studentWorkouts.complete(studentUserId, workoutId, UUID.randomUUID()));

        assertThat(results).allMatch(StudentWorkoutService.Completion::created);
        assertThat(sessionCount()).isEqualTo(PARALLEL);
    }

    // ================================================================ helpers

    /** Dispara PARALLEL execuções ao mesmo tempo (todas esperam o mesmo sinal de largada). */
    private <T> List<T> runConcurrently(Callable<T> task) throws Exception {
        ExecutorService pool = Executors.newFixedThreadPool(PARALLEL);
        try {
            CountDownLatch ready = new CountDownLatch(PARALLEL);
            CountDownLatch start = new CountDownLatch(1);
            List<Future<T>> futures = new ArrayList<>();
            for (int i = 0; i < PARALLEL; i++) {
                futures.add(pool.submit(() -> {
                    ready.countDown();
                    start.await();
                    return task.call();
                }));
            }
            assertThat(ready.await(10, TimeUnit.SECONDS)).isTrue();
            start.countDown();
            List<T> results = new ArrayList<>();
            for (Future<T> f : futures) {
                results.add(f.get(30, TimeUnit.SECONDS));
            }
            return results;
        } finally {
            pool.shutdownNow();
        }
    }

    private org.springframework.test.web.servlet.ResultActions complete(String key) throws Exception {
        return mvc.perform(post("/me/workouts/" + workoutId + "/sessions")
                .header(HttpHeaders.AUTHORIZATION, "Bearer " + student)
                .header("Idempotency-Key", key));
    }

    private long sessionCount() {
        return jdbc.queryForObject("SELECT COUNT(*) FROM workout_sessions WHERE workout_id = ?", Long.class, workoutId);
    }

    private String login(String email) throws Exception {
        MvcResult r = mvc.perform(post("/auth/login").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"email\":\"%s\",\"password\":\"%s\"}".formatted(email, PASSWORD)))
                .andExpect(status().isOk()).andReturn();
        return JsonPath.read(r.getResponse().getContentAsString(), "$.token");
    }

    private static long id(MvcResult r) throws Exception {
        return ((Number) JsonPath.read(r.getResponse().getContentAsString(), "$.id")).longValue();
    }
}

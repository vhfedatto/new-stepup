package br.com.stepup.flow;

import br.com.stepup.common.exception.ConflictException;
import br.com.stepup.support.Api;
import br.com.stepup.support.IntegrationTest;
import br.com.stepup.user.UserRepository;
import br.com.stepup.workout.StudentWorkoutService;
import br.com.stepup.workout.WorkoutService;
import br.com.stepup.workout.dto.WorkoutExerciseRequest;
import br.com.stepup.workout.dto.WorkoutUpdateRequest;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

import java.util.List;
import java.util.UUID;
import java.util.concurrent.*;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;

/**
 * v0.1.8 — janela de concorrência relatada na v0.1.7: edição estrutural × conclusão do mesmo treino.
 *
 * Uma transação segura a trava do treino de propósito (HOLD_MS) enquanto a outra operação roda em paralelo.
 * Com a trava (SELECT ... FOR UPDATE nas duas), a segunda ESPERA o commit da primeira e revalida o estado.
 * Sem ela, em READ COMMITTED a edição não enxergaria a conclusão ainda não confirmada e mudaria a estrutura
 * de um treino concluído (histórico inconsistente).
 */
@IntegrationTest
class EditCompletionConcurrencyIntegrationTest {

    private static final long HOLD_MS = 800;

    @Autowired MockMvc mvc;
    @Autowired UserRepository users;
    @Autowired PasswordEncoder encoder;
    @Autowired JdbcTemplate jdbc;
    @Autowired WorkoutService workoutService;
    @Autowired StudentWorkoutService studentWorkoutService;
    @Autowired PlatformTransactionManager transactionManager;

    private Api api;
    private long personalId;
    private long studentUserId;
    private long workout;
    private long squat;
    private long row;

    @BeforeEach
    void setUp() throws Exception {
        api = new Api(mvc, users, encoder);
        String personal = api.newPersonal("Personal");
        personalId = ((Number) Api.read(api.call(get("/auth/me"), personal).andReturn(), "$.id")).longValue();
        Api.Created s = api.createStudent(personal, "Concorrência Aluno", null);
        studentUserId = ((Number) Api.read(api.call(get("/auth/me"), api.login(s.email())).andReturn(), "$.id")).longValue();
        squat = api.createExercise(personal, "Agachamento");
        row = api.createExercise(personal, "Remada");
        workout = api.createWorkout(personal, s.linkId(), "Treino", new long[][]{{squat, 3, 12}});
    }

    @Test
    void conclusaoPrimeiro_edicaoEstruturalEspera_eRecebe409_estruturaIntacta() throws Exception {
        ExecutorService pool = Executors.newFixedThreadPool(2);
        CountDownLatch locked = new CountDownLatch(1);
        TransactionTemplate tx = new TransactionTemplate(transactionManager);

        Future<?> completion = pool.submit(() -> tx.executeWithoutResult(status -> {
            studentWorkoutService.complete(studentUserId, workout, UUID.randomUUID()); // trava + INSERT (ainda sem commit)
            locked.countDown();
            sleep(HOLD_MS);
        }));
        assertThat(locked.await(10, TimeUnit.SECONDS)).isTrue();

        long start = System.nanoTime();
        Future<Throwable> edit = pool.submit(() -> {
            try {
                workoutService.update(personalId, workout, structural());
                return null;
            } catch (Throwable t) {
                return t;
            }
        });
        Throwable editError = edit.get(15, TimeUnit.SECONDS);
        long waitedMs = TimeUnit.NANOSECONDS.toMillis(System.nanoTime() - start);
        completion.get(15, TimeUnit.SECONDS);
        pool.shutdown();

        assertThat(waitedMs).as("a edição esperou a conclusão terminar").isGreaterThanOrEqualTo(HOLD_MS / 2);
        assertThat(editError).isInstanceOf(ConflictException.class);
        assertThat(sessions()).isEqualTo(1);
        assertThat(items()).containsExactly(squat + ":3:12"); // estrutura do treino concluído não mudou
    }

    @Test
    void edicaoPrimeiro_conclusaoEspera_eRegistraSobreAEstruturaJaConfirmada() throws Exception {
        ExecutorService pool = Executors.newFixedThreadPool(2);
        CountDownLatch locked = new CountDownLatch(1);
        TransactionTemplate tx = new TransactionTemplate(transactionManager);

        Future<?> edit = pool.submit(() -> tx.executeWithoutResult(status -> {
            workoutService.update(personalId, workout, structural()); // trava + troca de itens (sem commit)
            locked.countDown();
            sleep(HOLD_MS);
        }));
        assertThat(locked.await(10, TimeUnit.SECONDS)).isTrue();

        long start = System.nanoTime();
        Future<?> completion = pool.submit(() -> studentWorkoutService.complete(studentUserId, workout, UUID.randomUUID()));
        completion.get(15, TimeUnit.SECONDS);
        long waitedMs = TimeUnit.NANOSECONDS.toMillis(System.nanoTime() - start);
        edit.get(15, TimeUnit.SECONDS);
        pool.shutdown();

        assertThat(waitedMs).as("a conclusão esperou a edição terminar").isGreaterThanOrEqualTo(HOLD_MS / 2);
        assertThat(sessions()).isEqualTo(1);
        assertThat(items()).containsExactly(row + ":4:10", squat + ":2:20");
        // depois da conclusão, a estrutura fica travada (regra de treino concluído)
        try {
            workoutService.update(personalId, workout, new WorkoutUpdateRequest("Treino", List.of(new WorkoutExerciseRequest(squat, 1, 1, null))));
            throw new AssertionError("deveria recusar mudança estrutural após conclusão");
        } catch (ConflictException expected) {
            assertThat(items()).containsExactly(row + ":4:10", squat + ":2:20");
        }
    }

    private WorkoutUpdateRequest structural() {
        return new WorkoutUpdateRequest("Treino editado", List.of(
                new WorkoutExerciseRequest(row, 4, 10, null),
                new WorkoutExerciseRequest(squat, 2, 20, null)));
    }

    private long sessions() {
        return jdbc.queryForObject("SELECT COUNT(*) FROM workout_sessions WHERE workout_id = ?", Long.class, workout);
    }

    private List<String> items() {
        return jdbc.queryForList("SELECT exercise_id || ':' || sets || ':' || repetitions FROM workout_exercises "
                + "WHERE workout_id = ? ORDER BY position", String.class, workout);
    }

    private static void sleep(long ms) {
        try {
            Thread.sleep(ms);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        }
    }
}

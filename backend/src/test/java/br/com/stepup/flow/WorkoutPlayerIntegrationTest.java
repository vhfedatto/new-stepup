package br.com.stepup.flow;

import br.com.stepup.support.Api;
import br.com.stepup.support.IntegrationTest;
import br.com.stepup.user.UserRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.web.servlet.MockMvc;

import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.*;

import static br.com.stepup.support.Api.json;
import static br.com.stepup.support.Api.withKey;
import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

/**
 * v1.2.x — Workout Player: o progresso de negócio (séries, cargas, duração cronometrada, conclusão) fica no
 * servidor, série a série. Repetir a mesma série (duplo clique, retry, refresh) nunca duplica; só o titular grava;
 * séries antigas continuam sem duração (nada é inventado).
 */
@IntegrationTest
class WorkoutPlayerIntegrationTest {

    @Autowired MockMvc mvc;
    @Autowired UserRepository users;
    @Autowired PasswordEncoder encoder;
    @Autowired JdbcTemplate jdbc;

    private Api api;
    private String personal;
    private String student;
    private long workout;

    @BeforeEach
    void setUp() throws Exception {
        api = new Api(mvc, users, encoder);
        personal = api.newPersonal("Personal Player");
        Api.Created s = api.createStudent(personal, "Bia Player", null);
        student = api.login(s.email());
        long bench = api.createExercise(personal, "Supino reto");
        long plank = api.createExercise(personal, "Prancha");
        workout = api.createWorkout(personal, s.linkId(), "Treino Player", new long[][]{{bench, 2, 10}, {plank, 1, 1}});
        api.call(post("/me/workouts/" + workout + "/execution"), student).andExpect(status().isCreated());
    }

    private String setPath(int position, int set) {
        return "/me/workouts/" + workout + "/execution/exercises/" + position + "/sets/" + set;
    }

    @Test
    void seriePorSerie_comCargaEDuracao_repetirNaoDuplica_eFinalizaUmaVez() throws Exception {
        // série 1 conforme prescrito, com a carga usada e o tempo cronometrado
        api.send(put(setPath(1, 1)), student, json("{'reps':10,'load':20,'unit':'kg','durationSeconds':42}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.exercises[0].sets", hasSize(1)))
                .andExpect(jsonPath("$.exercises[0].sets[0].durationSeconds").value(42))
                .andExpect(jsonPath("$.exercises[0].sets[0].loadType").value("WEIGHT"))
                .andExpect(jsonPath("$.exercises[0].done").value(false)); // salvar série não conclui o exercício

        // duplo clique / retry da MESMA série: atualiza a mesma linha; sem duração = mantém a medida
        api.send(put(setPath(1, 1)), student, json("{'reps':9,'load':20,'unit':'kg'}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.exercises[0].sets", hasSize(1)))
                .andExpect(jsonPath("$.exercises[0].sets[0].reps").value(9))
                .andExpect(jsonPath("$.exercises[0].sets[0].durationSeconds").value(42));

        // série 2 sem cronômetro e com carga diferente: duração fica nula
        api.send(put(setPath(1, 2)), student, json("{'reps':8,'load':22.5,'unit':'kg'}"))
                .andExpect(jsonPath("$.exercises[0].sets[1].durationSeconds").doesNotExist())
                .andExpect(jsonPath("$.exercises[0].sets[1].load").value(22.5));

        // exercício de peso corporal: sem carga externa
        api.send(put(setPath(2, 1)), student, json("{'reps':1,'loadType':'NONE','durationSeconds':60}"))
                .andExpect(jsonPath("$.exercises[1].sets[0].loadType").value("NONE"))
                .andExpect(jsonPath("$.exercises[1].sets[0].load").doesNotExist());

        // "refresh": tudo vem do banco
        api.call(get("/me/workouts/" + workout + "/execution"), student)
                .andExpect(jsonPath("$.exercises[0].sets[*].reps", contains(9, 8)))
                .andExpect(jsonPath("$.exercises[1].sets[0].durationSeconds").value(60))
                .andExpect(jsonPath("$.doneCount").value(0));

        // conclusão explícita de cada exercício (com observação opcional)
        api.send(post("/me/workouts/" + workout + "/execution/exercises/1/complete"), student, json("{'note':'Última pesada'}"))
                .andExpect(jsonPath("$.exercises[0].done").value(true))
                .andExpect(jsonPath("$.exercises[0].performedReps", contains(9, 8)));
        // completar de novo (duplo clique) não muda nada além do horário
        api.send(post("/me/workouts/" + workout + "/execution/exercises/1/complete"), student, json("{'note':'Última pesada'}"))
                .andExpect(jsonPath("$.doneCount").value(1));
        api.send(post("/me/workouts/" + workout + "/execution/exercises/2/complete"), student, "{}")
                .andExpect(jsonPath("$.doneCount").value(2));

        UUID key = UUID.randomUUID();
        api.call(withKey(post("/me/workouts/" + workout + "/execution/finish"), key), student).andExpect(status().isCreated());
        api.call(withKey(post("/me/workouts/" + workout + "/execution/finish"), key), student)
                .andExpect(status().isOk()).andExpect(header().string("Idempotent-Replayed", "true"));
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM workout_sessions WHERE workout_id = ?", Long.class, workout)).isEqualTo(1);
        assertThat(jdbc.queryForList("SELECT s.duration_seconds FROM execution_sets s JOIN execution_exercises e ON e.id = s.execution_exercise_id "
                + "JOIN workout_executions x ON x.id = e.execution_id WHERE x.workout_id = ? ORDER BY e.position, s.set_number", Integer.class, workout))
                .containsExactly(42, null, 60);

        // depois de finalizar, não há execução em andamento para gravar séries
        api.send(put(setPath(1, 3)), student, json("{'reps':5}")).andExpect(status().isConflict());
        // o personal vê as durações no histórico do aluno
        api.call(get("/workouts/" + workout + "/executions"), personal)
                .andExpect(jsonPath("$[0].exercises[0].sets[0].durationSeconds").value(42));
    }

    @Test
    void validacao_duracaoForaDoLimite_eSeriesForaDeOrdem() throws Exception {
        api.send(put(setPath(1, 1)), student, json("{'reps':10,'durationSeconds':0}")).andExpect(status().isBadRequest());
        api.send(put(setPath(1, 1)), student, json("{'reps':10,'durationSeconds':21601}")).andExpect(status().isBadRequest());
        api.send(put(setPath(1, 3)), student, json("{'reps':10}")).andExpect(status().isConflict()); // pula a 1 e a 2
        api.send(put(setPath(1, 1)), student, json("{'reps':10,'durationSeconds':21600}")).andExpect(status().isOk());
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM execution_sets s JOIN execution_exercises e ON e.id = s.execution_exercise_id "
                + "JOIN workout_executions x ON x.id = e.execution_id WHERE x.workout_id = ?", Long.class, workout)).isEqualTo(1);
    }

    @Test
    void seguranca_soOTitularGrava_personalNaoFingeSerAluno_arquivadoBloqueia() throws Exception {
        Api.Created other = api.createStudent(personal, "Outra Aluna", null);
        String otherStudent = api.login(other.email());
        api.send(put(setPath(1, 1)), otherStudent, json("{'reps':10}")).andExpect(status().isNotFound());
        api.send(post("/me/workouts/" + workout + "/execution/exercises/1/complete"), otherStudent, "{}").andExpect(status().isNotFound());
        api.call(withKey(post("/me/workouts/" + workout + "/execution/finish"), UUID.randomUUID()), otherStudent).andExpect(status().isNotFound());
        // o personal (autor do treino) não registra execução no lugar do aluno
        api.send(put(setPath(1, 1)), personal, json("{'reps':10}")).andExpect(status().isForbidden());
        api.call(post("/me/workouts/" + workout + "/execution"), personal).andExpect(status().isForbidden());

        api.call(post("/workouts/" + workout + "/archive"), personal).andExpect(status().isNoContent());
        api.send(put(setPath(1, 1)), student, json("{'reps':10}")).andExpect(status().isNotFound());
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM execution_sets s JOIN execution_exercises e ON e.id = s.execution_exercise_id "
                + "JOIN workout_executions x ON x.id = e.execution_id WHERE x.workout_id = ?", Long.class, workout)).isZero();
    }

    @Test
    void concorrencia_mesmaSerieEmParalelo_geraUmaLinha_eIniciarEmParaleloUmaExecucao() throws Exception {
        ExecutorService pool = Executors.newFixedThreadPool(4);
        try {
            List<Future<Integer>> saves = new ArrayList<>();
            for (int i = 0; i < 4; i++) {
                int reps = 10 - i;
                saves.add(pool.submit(() -> api.send(put(setPath(1, 1)), student, json("{'reps':" + reps + "}"))
                        .andReturn().getResponse().getStatus()));
            }
            for (Future<Integer> f : saves) assertThat(f.get(30, TimeUnit.SECONDS)).isEqualTo(200);
            assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM execution_sets s JOIN execution_exercises e ON e.id = s.execution_exercise_id "
                    + "JOIN workout_executions x ON x.id = e.execution_id WHERE x.workout_id = ? AND e.position = 1", Long.class, workout)).isEqualTo(1);

            // outro treino: dois "Iniciar treino" simultâneos (duplo toque) = uma execução só
            Api.Created s2 = api.createStudent(personal, "Caio Player", null);
            String student2 = api.login(s2.email());
            long ex = api.createExercise(personal, "Remada");
            long w2 = api.createWorkout(personal, s2.linkId(), "Treino 2", new long[][]{{ex, 3, 10}});
            List<Future<Integer>> starts = new ArrayList<>();
            for (int i = 0; i < 4; i++) {
                starts.add(pool.submit(() -> api.call(post("/me/workouts/" + w2 + "/execution"), student2).andReturn().getResponse().getStatus()));
            }
            int created = 0;
            for (Future<Integer> f : starts) {
                int status = f.get(30, TimeUnit.SECONDS);
                assertThat(status).isIn(200, 201);
                if (status == 201) created++;
            }
            assertThat(created).isEqualTo(1);
            assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM workout_executions WHERE workout_id = ?", Long.class, w2)).isEqualTo(1);
        } finally {
            pool.shutdownNow();
        }
    }

    @Test
    void legado_registroPeloContratoAnterior_naoGanhaDuracao() throws Exception {
        // contrato v0.1.8 (só repetições) e v0.1.2 (séries sem duração) continuam funcionando
        api.recordExercise(student, workout, 1, "[10,10]").andExpect(status().isOk())
                .andExpect(jsonPath("$.exercises[0].sets[*].durationSeconds", everyItem(nullValue())));
        api.send(put("/me/workouts/" + workout + "/execution/exercises/2"), student, json("{'sets':[{'reps':1,'loadType':'NONE'}]}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.exercises[1].sets[0].durationSeconds").doesNotExist());
    }
}

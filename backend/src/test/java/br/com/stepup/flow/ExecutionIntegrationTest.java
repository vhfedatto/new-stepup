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

import java.util.UUID;

import static br.com.stepup.support.Api.json;
import static br.com.stepup.support.Api.withKey;
import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

/** v0.1.8 — execução do treino exercício a exercício, com persistência real e histórico imutável. */
@IntegrationTest
class ExecutionIntegrationTest {

    @Autowired MockMvc mvc;
    @Autowired UserRepository users;
    @Autowired PasswordEncoder encoder;
    @Autowired JdbcTemplate jdbc;

    private Api api;
    private String personal;
    private String student;
    private long workout;
    private long squat;
    private long linkId;

    @BeforeEach
    void setUp() throws Exception {
        api = new Api(mvc, users, encoder);
        personal = api.newPersonal("Personal");
        Api.Created s = api.createStudent(personal, "Rafa Almeida", null);
        student = api.login(s.email());
        linkId = s.linkId();
        squat = api.createExercise(personal, "Agachamento livre");
        long row = api.createExercise(personal, "Remada curvada");
        workout = api.createWorkout(personal, s.linkId(), "Treino A", new long[][]{{squat, 3, 12}, {row, 4, 10}});
    }

    @Test
    void iniciar_retomar_registrarPadraoEModificado_progressoPersiste_finalizar() throws Exception {
        api.call(get("/me/workouts/" + workout + "/execution"), student).andExpect(status().isNoContent()); // não iniciada

        long execution = Api.id(api.call(post("/me/workouts/" + workout + "/execution"), student)
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.status").value("IN_PROGRESS"))
                .andExpect(jsonPath("$.doneCount").value(0))
                .andExpect(jsonPath("$.exercises[0].prescribedSets").value(3))
                .andExpect(jsonPath("$.exercises[0].prescribedReps").value(12))
                .andExpect(jsonPath("$.exercises[0].done").value(false)) // pré-preencher não conclui
                .andReturn());
        // iniciar de novo = retomar a MESMA execução
        api.call(post("/me/workouts/" + workout + "/execution"), student).andExpect(status().isOk()).andExpect(jsonPath("$.id").value(execution));

        // conforme prescrito (3 × 12)
        api.recordExercise(student, workout, 1, "[12,12,12]").andExpect(status().isOk())
                .andExpect(jsonPath("$.doneCount").value(1))
                .andExpect(jsonPath("$.exercises[0].performedReps", contains(12, 12, 12)));

        // "atualizar a página / outro dispositivo": o progresso vem do banco
        api.call(get("/me/workouts/" + workout + "/execution"), student).andExpect(status().isOk())
                .andExpect(jsonPath("$.id").value(execution))
                .andExpect(jsonPath("$.doneCount").value(1))
                .andExpect(jsonPath("$.exercises[1].done").value(false));

        // finalizar com pendência → 409, nada gravado
        api.call(withKey(post("/me/workouts/" + workout + "/execution/finish"), UUID.randomUUID()), student)
                .andExpect(status().isConflict()).andExpect(jsonPath("$.message", containsString("1 de 2")));
        assertThat(sessions()).isZero();

        // diferente do prescrito: 4 séries prescritas, feitas 3 (10, 9, 8) + observação
        api.send(put("/me/workouts/" + workout + "/execution/exercises/2"), student, json("{'reps':[10,9,8],'note':'Última série pesada'}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.exercises[1].performedReps", contains(10, 9, 8)))
                .andExpect(jsonPath("$.exercises[1].note").value("Última série pesada"));

        UUID key = UUID.randomUUID();
        api.call(withKey(post("/me/workouts/" + workout + "/execution/finish"), key), student)
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.status").value("COMPLETED"))
                .andExpect(jsonPath("$.sessionId").isNumber());
        // duplo envio: mesma conclusão, sem duplicar
        api.call(withKey(post("/me/workouts/" + workout + "/execution/finish"), key), student)
                .andExpect(status().isOk()).andExpect(header().string("Idempotent-Replayed", "true"));
        assertThat(sessions()).isEqualTo(1);
        api.call(get("/me/workouts/" + workout + "/execution"), student).andExpect(status().isNoContent());
        api.call(get("/workouts/" + workout + "/executions"), personal)
                .andExpect(jsonPath("$", hasSize(1)))
                .andExpect(jsonPath("$[0].exercises[1].performedReps", contains(10, 9, 8)));
    }

    @Test
    void registrosInvalidos_400_desfazer_eSemExecucao409() throws Exception {
        api.recordExercise(student, workout, 1, "[12]").andExpect(status().isConflict()); // não iniciada
        api.call(post("/me/workouts/" + workout + "/execution"), student).andExpect(status().isCreated());
        api.recordExercise(student, workout, 1, "[]").andExpect(status().isBadRequest());
        api.recordExercise(student, workout, 1, "[0,12]").andExpect(status().isBadRequest());
        api.recordExercise(student, workout, 1, "[501]").andExpect(status().isBadRequest());
        api.recordExercise(student, workout, 9, "[12]").andExpect(status().isNotFound());

        api.recordExercise(student, workout, 1, "[12,12,12]").andExpect(jsonPath("$.doneCount").value(1));
        api.call(delete("/me/workouts/" + workout + "/execution/exercises/1"), student)
                .andExpect(status().isOk()).andExpect(jsonPath("$.doneCount").value(0))
                .andExpect(jsonPath("$.exercises[0].performedReps").doesNotExist());
    }

    @Test
    void variasSessoes_snapshotResisteAEdicao_eConclusaoLegadaContinuaValida() throws Exception {
        // sessão 1 completa
        finishAll("[12,12,12]", "[10,10,10,10]");
        // conclusão legada (rota original, sem detalhe) continua aceita
        api.call(withKey(post("/me/workouts/" + workout + "/sessions"), UUID.randomUUID()), student).andExpect(status().isCreated());
        assertThat(sessions()).isEqualTo(2);

        // treino concluído: estrutura imutável (regra v0.1.7 preservada)
        api.send(put("/workouts/" + workout), personal, json("{'name':'Treino A','exercises':[{'exerciseId':%d,'sets':5,'repetitions':5}]}", squat))
                .andExpect(status().isConflict());

        // sessão 2: nova execução independente da primeira
        long second = Api.id(api.call(post("/me/workouts/" + workout + "/execution"), student).andExpect(status().isCreated()).andReturn());
        api.recordExercise(student, workout, 1, "[12,11,10]");
        api.recordExercise(student, workout, 2, "[10,10,10,10]");
        api.call(withKey(post("/me/workouts/" + workout + "/execution/finish"), UUID.randomUUID()), student).andExpect(status().isCreated());
        api.call(get("/workouts/" + workout + "/executions"), personal)
                .andExpect(jsonPath("$", hasSize(2)))
                .andExpect(jsonPath("$[0].id").value(second))
                .andExpect(jsonPath("$[0].exercises[0].performedReps", contains(12, 11, 10)))
                .andExpect(jsonPath("$[1].exercises[0].performedReps", contains(12, 12, 12)));
    }

    @Test
    void execucaoEmAndamento_guardaAPrescricaoDoInicio_mesmoComEdicaoDoTreino() throws Exception {
        api.call(post("/me/workouts/" + workout + "/execution"), student).andExpect(status().isCreated());
        // treino nunca concluído: o personal pode mudar a estrutura
        api.send(put("/workouts/" + workout), personal, json("{'name':'Treino A v2','exercises':[{'exerciseId':%d,'sets':5,'repetitions':5}]}", squat))
                .andExpect(status().isOk());
        // a execução em andamento mantém o que estava prescrito quando o aluno começou
        api.call(get("/me/workouts/" + workout + "/execution"), student)
                .andExpect(jsonPath("$.total").value(2))
                .andExpect(jsonPath("$.exercises[0].prescribedSets").value(3))
                .andExpect(jsonPath("$.exercises[1].name").value("Remada curvada"));
        api.recordExercise(student, workout, 1, "[12,12,12]");
        api.recordExercise(student, workout, 2, "[10,10,10,10]");
        api.call(withKey(post("/me/workouts/" + workout + "/execution/finish"), UUID.randomUUID()), student).andExpect(status().isCreated());
        api.call(get("/workouts/" + workout + "/executions"), personal)
                .andExpect(jsonPath("$[0].exercises", hasSize(2)))
                .andExpect(jsonPath("$[0].exercises[0].prescribedReps").value(12));
    }

    @Test
    void exclusaoProtegida_arquivadoSomeDaExecucao_eOutroAlunoNaoAcessa() throws Exception {
        api.call(post("/me/workouts/" + workout + "/execution"), student).andExpect(status().isCreated());
        // execução em andamento é registro do aluno: não se apaga
        api.call(delete("/workouts/" + workout + "/permanent"), personal).andExpect(status().isConflict());

        Api.Created other = api.createStudent(personal, "Outro Aluno", null);
        String otherStudent = api.login(other.email());
        api.call(get("/me/workouts/" + workout + "/execution"), otherStudent).andExpect(status().isNotFound());
        api.call(post("/me/workouts/" + workout + "/execution"), otherStudent).andExpect(status().isNotFound());
        api.recordExercise(otherStudent, workout, 1, "[12]").andExpect(status().isNotFound());

        api.call(post("/workouts/" + workout + "/archive"), personal).andExpect(status().isNoContent());
        api.call(get("/me/workouts/" + workout + "/execution"), student).andExpect(status().isNotFound());
        api.recordExercise(student, workout, 1, "[12,12,12]").andExpect(status().isNotFound());
        api.call(get("/me/workouts/" + workout + "/execution"), personal).andExpect(status().isForbidden());
    }

    /** v0.1.9: resumos de treino (aluno e personal) trazem a execução em andamento, sem chamada extra por treino. */
    @Test
    void resumos_trazemExecucaoEmAndamento_eSomemAoFinalizar() throws Exception {
        api.call(get("/me/workouts"), student).andExpect(status().isOk())
                .andExpect(jsonPath("$[0].inProgress").value(nullValue()));

        api.call(post("/me/workouts/" + workout + "/execution"), student).andExpect(status().isCreated());
        api.recordExercise(student, workout, 1, "[12,12,12]").andExpect(status().isOk());

        api.call(get("/me/workouts"), student).andExpect(status().isOk())
                .andExpect(jsonPath("$[0].inProgress.doneCount").value(1))
                .andExpect(jsonPath("$[0].inProgress.total").value(2))
                .andExpect(jsonPath("$[0].inProgress.startedAt").isString());
        api.call(get("/students/" + linkId + "/workouts"), personal).andExpect(status().isOk())
                .andExpect(jsonPath("$[0].inProgress.doneCount").value(1));
        api.call(get("/workouts"), personal).andExpect(status().isOk())
                .andExpect(jsonPath("$[?(@.id == " + workout + ")].inProgress.total", contains(2)));

        // Outro personal não enxerga os treinos (nem o andamento) deste aluno.
        String stranger = api.newPersonal("Outro");
        api.call(get("/students/" + linkId + "/workouts"), stranger).andExpect(status().isNotFound());

        api.recordExercise(student, workout, 2, "[10,10,10,10]").andExpect(status().isOk());
        api.call(withKey(post("/me/workouts/" + workout + "/execution/finish"), UUID.randomUUID()), student).andExpect(status().isCreated());
        api.call(get("/me/workouts"), student)
                .andExpect(jsonPath("$[0].inProgress").value(nullValue()))
                .andExpect(jsonPath("$[0].completionCount").value(1));
    }

    private void finishAll(String first, String second) throws Exception {
        api.call(post("/me/workouts/" + workout + "/execution"), student).andExpect(status().isCreated());
        api.recordExercise(student, workout, 1, first).andExpect(status().isOk());
        api.recordExercise(student, workout, 2, second).andExpect(status().isOk());
        api.call(withKey(post("/me/workouts/" + workout + "/execution/finish"), UUID.randomUUID()), student).andExpect(status().isCreated());
    }

    private long sessions() {
        return jdbc.queryForObject("SELECT COUNT(*) FROM workout_sessions WHERE workout_id = ?", Long.class, workout);
    }
}

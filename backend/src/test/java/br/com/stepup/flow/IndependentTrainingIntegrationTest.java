package br.com.stepup.flow;

import br.com.stepup.support.Api;
import br.com.stepup.support.IntegrationTest;
import br.com.stepup.user.UserRepository;
import com.jayway.jsonpath.JsonPath;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;

import java.util.Map;
import java.util.UUID;

import static br.com.stepup.support.Api.json;
import static br.com.stepup.support.Api.withKey;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.hamcrest.Matchers.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

/**
 * v0.1.2 — Independent Training: o aluno é titular do próprio treino e do próprio histórico; o personal é um
 * colaborador autorizado, nunca um requisito.
 */
@IntegrationTest
class IndependentTrainingIntegrationTest {

    @Autowired MockMvc mvc;
    @Autowired UserRepository users;
    @Autowired PasswordEncoder encoder;
    @Autowired JdbcTemplate jdbc;

    private Api api;

    @BeforeEach
    void setUp() {
        api = new Api(mvc, users, encoder);
    }

    // ------------------------------------------------------------------ helpers

    private record Student(String token, String email, String username, long userId) {
    }

    /** Aluno que se cadastra sozinho (sem personal). */
    private Student register(String name) throws Exception {
        String email = Api.email("indep");
        String username = "ind" + UUID.randomUUID().toString().substring(0, 8);
        MvcResult r = mvc.perform(post("/auth/register").contentType(MediaType.APPLICATION_JSON).content(json(
                        "{'name':'%s','email':'%s','username':'%s','password':'stepup123','passwordConfirmation':'stepup123','accountType':'STUDENT'}",
                        name, email, username)))
                .andExpect(status().isCreated()).andReturn();
        long userId = jdbc.queryForObject("SELECT id FROM users WHERE email = ?", Long.class, email);
        return new Student(Api.read(r, "$.token"), email, username, userId);
    }

    private long catalog(String slug) {
        return jdbc.queryForObject("SELECT id FROM exercises WHERE catalog_slug = ?", Long.class, slug);
    }

    private long createOwn(String token, String name, String itemsJson) throws Exception {
        return Api.id(api.send(post("/me/workouts"), token, json("{'name':'%s','exercises':[", name) + itemsJson + "]}")
                .andExpect(status().isCreated()).andReturn());
    }

    private static String item(long exerciseId, int sets, int reps) {
        return json("{'exerciseId':%d,'sets':%d,'repetitions':%d,'restSeconds':90}", exerciseId, sets, reps);
    }

    private long startExecution(String token, long workout) throws Exception {
        return Api.id(api.call(post("/me/workouts/" + workout + "/execution"), token).andExpect(status().isCreated()).andReturn());
    }

    private void saveSet(String token, long workout, int position, int set, String body) throws Exception {
        api.send(put("/me/workouts/" + workout + "/execution/exercises/" + position + "/sets/" + set), token, json(body))
                .andExpect(status().isOk());
    }

    private void finish(String token, long workout) throws Exception {
        api.call(withKey(post("/me/workouts/" + workout + "/execution/finish"), UUID.randomUUID()), token).andExpect(status().isCreated());
    }

    private long audit(long userId, String action) {
        return jdbc.queryForObject("SELECT COUNT(*) FROM training_audit_events WHERE subject_user_id = ? AND action = ?",
                Long.class, userId, action);
    }

    /** Personal convida o aluno pelo @username e o aluno aceita. Devolve o id do vínculo. */
    private long link(String personal, Student student) throws Exception {
        long request = Api.id(api.send(post("/link-requests"), personal, json("{'username':'%s'}", student.username()))
                .andExpect(status().isCreated()).andReturn());
        api.call(post("/me/link-requests/" + request + "/accept"), student.token()).andExpect(status().isOk());
        return jdbc.queryForObject("SELECT id FROM students WHERE user_id = ? AND active", Long.class, student.userId());
    }

    // ------------------------------------------------------------------ aluno independente

    @Test
    void alunoSemPersonal_comecaVazio_catalogoGlobalDisponivel_eNadaECriadoAutomaticamente() throws Exception {
        Student ana = register("Ana Solo");
        api.call(get("/me/workouts"), ana.token()).andExpect(status().isOk()).andExpect(jsonPath("$", hasSize(0)));
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM workouts WHERE owner_user_id = ?", Long.class, ana.userId())).isZero();

        // catálogo global (sem seed dev) visível, sem cópia por usuário
        long before = jdbc.queryForObject("SELECT COUNT(*) FROM exercises", Long.class);
        api.call(get("/me/exercises"), ana.token()).andExpect(status().isOk())
                .andExpect(jsonPath("$.length()", greaterThanOrEqualTo(60)))
                .andExpect(jsonPath("$[?(@.source == 'CATALOG')]", hasSize(greaterThanOrEqualTo(60))))
                .andExpect(jsonPath("$[?(@.source == 'PROFESSIONAL')]", hasSize(0)));
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM exercises", Long.class)).isEqualTo(before);
    }

    @Test
    void criarEditarReordenarDuplicarArquivarRestaurarEExcluir_treinoProprio() throws Exception {
        Student ana = register("Ana Crud");
        long supino = catalog("supino-reto-com-barra");
        long custom = Api.id(api.send(post("/me/exercises"), ana.token(),
                        json("{'name':'Remada no banco da praça','muscleGroup':'Costas','equipment':'Halteres'}"))
                .andExpect(status().isCreated()).andExpect(jsonPath("$.source").value("CUSTOM")).andReturn());

        String items = json("{'exerciseId':%d,'sets':4,'repetitions':8,'restSeconds':120,'load':60.5,'loadUnit':'kg','notes':'pegada fechada'}", supino)
                + "," + json("{'exerciseId':%d,'sets':3,'repetitions':12,'load':45,'loadUnit':'LB'}", custom);
        long workout = Api.id(api.send(post("/me/workouts"), ana.token(),
                        json("{'name':'Treino A','description':'Peito e costas','exercises':[") + items + "]}")
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.origin").value("INDEPENDENT"))
                .andExpect(jsonPath("$.description").value("Peito e costas"))
                .andExpect(jsonPath("$.authorName").value("Ana Crud"))
                .andExpect(jsonPath("$.studentId").doesNotExist())
                .andExpect(jsonPath("$.access.editable").value(true))
                .andExpect(jsonPath("$.exercises[0].load").value(60.5))
                .andExpect(jsonPath("$.exercises[0].loadUnit").value("KG"))
                .andExpect(jsonPath("$.exercises[0].notes").value("pegada fechada"))
                .andExpect(jsonPath("$.exercises[1].loadUnit").value("LB"))
                .andExpect(jsonPath("$.exercises[1].source").value("CUSTOM"))
                .andReturn());
        api.call(get("/me/workouts"), ana.token()).andExpect(jsonPath("$", hasSize(1)))
                .andExpect(jsonPath("$[0].origin").value("INDEPENDENT"));

        // editar: renomear + reordenar + remover a carga
        String reordered = json("{'exerciseId':%d,'sets':3,'repetitions':12}", custom) + "," + item(supino, 4, 8);
        api.send(put("/me/workouts/" + workout), ana.token(), json("{'name':'Treino A1','exercises':[") + reordered + "]}")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.name").value("Treino A1"))
                .andExpect(jsonPath("$.exercises[0].exerciseId").value(custom))
                .andExpect(jsonPath("$.exercises[1].load").doesNotExist());

        // duplicar
        long copy = Api.id(api.call(post("/me/workouts/" + workout + "/duplicate"), ana.token())
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.copiedFromWorkoutId").value(workout))
                .andExpect(jsonPath("$.exercises", hasSize(2))).andReturn());
        assertThat(copy).isNotEqualTo(workout);

        // arquivar / restaurar
        api.call(post("/me/workouts/" + copy + "/archive"), ana.token()).andExpect(status().isNoContent());
        api.call(get("/me/workouts"), ana.token()).andExpect(jsonPath("$", hasSize(1)));
        api.call(get("/me/workouts?status=archived"), ana.token()).andExpect(jsonPath("$[0].id").value(copy));
        api.call(post("/me/workouts/" + copy + "/restore"), ana.token()).andExpect(status().isOk()).andExpect(jsonPath("$.active").value(true));

        // excluir sem histórico = físico
        api.call(delete("/me/workouts/" + copy), ana.token()).andExpect(status().isNoContent());
        api.call(get("/me/workouts/" + copy), ana.token()).andExpect(status().isNotFound());

        // com histórico: 409; arquivar continua possível
        startExecution(ana.token(), workout);
        api.send(put("/me/workouts/" + workout + "/execution/exercises/1"), ana.token(), json("{'reps':[12,12,12]}")).andExpect(status().isOk());
        api.send(put("/me/workouts/" + workout + "/execution/exercises/2"), ana.token(), json("{'reps':[8,8,8,8]}")).andExpect(status().isOk());
        finish(ana.token(), workout);
        api.call(delete("/me/workouts/" + workout), ana.token()).andExpect(status().isConflict());
        api.call(post("/me/workouts/" + workout + "/archive"), ana.token()).andExpect(status().isNoContent());

        assertThat(audit(ana.userId(), "WORKOUT_CREATED")).isEqualTo(1);
        assertThat(audit(ana.userId(), "WORKOUT_UPDATED")).isEqualTo(1);
        assertThat(audit(ana.userId(), "WORKOUT_DUPLICATED")).isEqualTo(1);
        assertThat(audit(ana.userId(), "WORKOUT_ARCHIVED")).isEqualTo(2);
        assertThat(audit(ana.userId(), "WORKOUT_RESTORED")).isEqualTo(1);
        assertThat(audit(ana.userId(), "WORKOUT_DELETED")).isEqualTo(1);
        assertThat(audit(ana.userId(), "EXECUTION_COMPLETED")).isEqualTo(1);
    }

    @Test
    void validacaoDeCargaUnidadeEExercicios() throws Exception {
        Student ana = register("Ana Valida");
        Student bia = register("Bia Outra");
        long supino = catalog("supino-reto-com-barra");
        long biaCustom = Api.id(api.send(post("/me/exercises"), bia.token(), json("{'name':'Exercício da Bia','muscleGroup':'Pernas'}"))
                .andExpect(status().isCreated()).andReturn());
        String personal = api.newPersonal("Personal Privado");
        long privateEx = api.createExercise(personal, "Exercício privado do personal");

        String base = "{'name':'X','exercises':[{'exerciseId':%d,'sets':3,'repetitions':10%s}]}";
        api.send(post("/me/workouts"), ana.token(), json(base, supino, ",'load':-1,'loadUnit':'kg'")).andExpect(status().isBadRequest());
        api.send(post("/me/workouts"), ana.token(), json(base, supino, ",'load':1001,'loadUnit':'kg'"))
                .andExpect(status().isBadRequest()).andExpect(jsonPath("$.fieldErrors['exercises[0].load']").exists());
        api.send(post("/me/workouts"), ana.token(), json(base, supino, ",'load':2000,'loadUnit':'lb'")).andExpect(status().isCreated()); // ≤ 2200 lb
        api.send(post("/me/workouts"), ana.token(), json(base, supino, ",'load':10.123,'loadUnit':'kg'")).andExpect(status().isBadRequest());
        api.send(post("/me/workouts"), ana.token(), json(base, supino, ",'load':10,'loadUnit':'st'")).andExpect(status().isBadRequest());
        api.send(post("/me/workouts"), ana.token(), json(base, supino, ",'load':10"))
                .andExpect(status().isBadRequest()).andExpect(jsonPath("$.fieldErrors['exercises[0].loadUnit']").exists());

        // exercício privado de outro aluno ou de um personal: nunca utilizável nem visível
        api.send(post("/me/workouts"), ana.token(), "{\"name\":\"X\",\"exercises\":[" + item(biaCustom, 3, 10) + "]}")
                .andExpect(status().is4xxClientError());
        api.send(post("/me/workouts"), ana.token(), "{\"name\":\"X\",\"exercises\":[" + item(privateEx, 3, 10) + "]}")
                .andExpect(status().is4xxClientError());
        String list = api.call(get("/me/exercises"), ana.token()).andReturn().getResponse().getContentAsString();
        assertThat(list).doesNotContain("Exercício da Bia").doesNotContain("Exercício privado do personal");
        api.send(put("/me/exercises/" + biaCustom), ana.token(), json("{'name':'Hack','muscleGroup':'Pernas'}")).andExpect(status().isNotFound());
        api.call(delete("/me/exercises/" + supino), ana.token()).andExpect(status().isNotFound()); // catálogo não é do aluno
    }

    @Test
    void isolamentoEntreAlunos_404EmTudo() throws Exception {
        Student ana = register("Ana Iso");
        Student bia = register("Bia Iso");
        long supino = catalog("supino-reto-com-barra");
        long workout = createOwn(ana.token(), "Treino da Ana", item(supino, 3, 10));
        api.call(get("/me/workouts/" + workout), bia.token()).andExpect(status().isNotFound());
        api.send(put("/me/workouts/" + workout), bia.token(), "{\"name\":\"Hack\",\"exercises\":[" + item(supino, 1, 1) + "]}")
                .andExpect(status().isNotFound());
        api.call(post("/me/workouts/" + workout + "/duplicate"), bia.token()).andExpect(status().isNotFound());
        api.call(post("/me/workouts/" + workout + "/execution"), bia.token()).andExpect(status().isNotFound());
        api.call(delete("/me/workouts/" + workout), bia.token()).andExpect(status().isNotFound());
        startExecution(ana.token(), workout);
        api.send(put("/me/workouts/" + workout + "/execution/exercises/1/sets/1"), bia.token(), json("{'reps':10}")).andExpect(status().isNotFound());
        // personal sem vínculo também não enxerga
        String personal = api.newPersonal("Curioso");
        api.call(get("/workouts/" + workout), personal).andExpect(status().isNotFound());
    }

    // ------------------------------------------------------------------ execução por série

    @Test
    void execucaoPorSerie_cargaInformadaNenhumaOuDesconhecida_rpeRir_pularRetomarEFinalizar() throws Exception {
        Student ana = register("Ana Series");
        long supino = catalog("supino-reto-com-barra");
        long flexao = catalog("flexao-de-bracos");
        long crucifixo = catalog("crucifixo-com-halteres");
        long workout = createOwn(ana.token(), "Treino B",
                json("{'exerciseId':%d,'sets':3,'repetitions':10,'load':60,'loadUnit':'kg'}", supino) + "," + item(flexao, 2, 15) + "," + item(crucifixo, 3, 12));
        long execution = startExecution(ana.token(), workout);

        saveSet(ana.token(), workout, 1, 1, "{'reps':10,'load':60,'unit':'kg','rpe':7.5,'rir':2}");
        saveSet(ana.token(), workout, 1, 2, "{'reps':9,'load':132.5,'unit':'lb'}");
        saveSet(ana.token(), workout, 1, 3, "{'reps':8}"); // carga não informada
        String set4 = "/me/workouts/" + workout + "/execution/exercises/1/sets/4";
        api.send(put("/me/workouts/" + workout + "/execution/exercises/1/sets/5"), ana.token(), json("{'reps':8}")).andExpect(status().is4xxClientError()); // lacuna
        api.send(put(set4), ana.token(), json("{'reps':8,'rpe':7.3}")).andExpect(status().isBadRequest());
        api.send(put(set4), ana.token(), json("{'reps':8,'load':50}")).andExpect(status().isBadRequest());
        api.send(put(set4), ana.token(), json("{'reps':8,'rir':11}")).andExpect(status().isBadRequest());
        api.send(put(set4), ana.token(), json("{'reps':0}")).andExpect(status().isBadRequest());
        api.send(put(set4), ana.token(), json("{'reps':8,'loadType':'NONE','load':10,'unit':'kg'}")).andExpect(status().isBadRequest());
        // série extra além do prescrito e remoção da última
        saveSet(ana.token(), workout, 1, 4, "{'reps':6}");
        api.call(delete(set4), ana.token()).andExpect(status().isOk()).andExpect(jsonPath("$.exercises[0].sets", hasSize(3)));
        api.send(post("/me/workouts/" + workout + "/execution/exercises/1/complete"), ana.token(), json("{'note':'subiu bem'}"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.exercises[0].done").value(true))
                .andExpect(jsonPath("$.exercises[0].performedReps", contains(10, 9, 8)));

        // peso corporal: sem carga adicional
        saveSet(ana.token(), workout, 2, 1, "{'reps':15,'loadType':'NONE'}");
        saveSet(ana.token(), workout, 2, 2, "{'reps':12,'loadType':'bodyweight'}");
        api.call(post("/me/workouts/" + workout + "/execution/exercises/2/complete"), ana.token()).andExpect(status().isOk());

        // "recarregar": o progresso vem do servidor, com os tipos de carga distintos
        api.call(get("/me/workouts/" + workout + "/execution"), ana.token()).andExpect(status().isOk())
                .andExpect(jsonPath("$.id").value(execution))
                .andExpect(jsonPath("$.exercises[0].sets[0].loadType").value("WEIGHT"))
                .andExpect(jsonPath("$.exercises[0].sets[0].rpe").value(7.5))
                .andExpect(jsonPath("$.exercises[0].sets[0].rir").value(2))
                .andExpect(jsonPath("$.exercises[0].sets[1].unit").value("LB"))
                .andExpect(jsonPath("$.exercises[0].sets[2].loadType").doesNotExist())
                .andExpect(jsonPath("$.exercises[0].sets[2].load").doesNotExist())
                .andExpect(jsonPath("$.exercises[1].sets[0].loadType").value("NONE"))
                .andExpect(jsonPath("$.exercises[1].sets[1].loadType").value("NONE"));

        // pular o terceiro e finalizar
        api.call(post("/me/workouts/" + workout + "/execution/exercises/3/skip"), ana.token()).andExpect(status().isOk())
                .andExpect(jsonPath("$.exercises[2].skipped").value(true));
        UUID key = UUID.randomUUID();
        api.call(withKey(post("/me/workouts/" + workout + "/execution/finish"), key), ana.token()).andExpect(status().isCreated())
                .andExpect(jsonPath("$.status").value("COMPLETED")).andExpect(jsonPath("$.skippedCount").value(1));
        // repetição com a mesma chave (rede instável): mesma conclusão, nada duplicado
        api.call(withKey(post("/me/workouts/" + workout + "/execution/finish"), key), ana.token()).andExpect(status().isOk())
                .andExpect(header().string("Idempotent-Replayed", "true"));
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM workout_sessions WHERE workout_id = ?", Long.class, workout)).isEqualTo(1);

        // volume = 60×10 + (132,5 lb × 0,45359237)×9 ; a série sem carga e as de peso corporal ficam fora (≠ zero)
        double expected = Math.round((600 + 132.5 * 0.45359237 * 9) * 100) / 100.0;
        api.call(get("/me/history"), ana.token()).andExpect(status().isOk())
                .andExpect(jsonPath("$.scope").value("OWNER"))
                .andExpect(jsonPath("$.items", hasSize(1)))
                .andExpect(jsonPath("$.items[0].origin").value("INDEPENDENT"))
                .andExpect(jsonPath("$.items[0].sets").value(5))
                .andExpect(jsonPath("$.items[0].reps").value(54))
                .andExpect(jsonPath("$.items[0].exercisesSkipped").value(1))
                .andExpect(jsonPath("$.items[0].volumeKg").value(closeTo(expected, 0.01)));
        api.call(get("/me/evolution?range=all"), ana.token()).andExpect(status().isOk())
                .andExpect(jsonPath("$.trainingScope").value("OWNER"))
                .andExpect(jsonPath("$.summary.completedSessions").value(1))
                .andExpect(jsonPath("$.summary.trainingDays").value(1))
                .andExpect(jsonPath("$.summary.totalSets").value(5))
                .andExpect(jsonPath("$.summary.weightedSets").value(2))
                .andExpect(jsonPath("$.summary.volumeKg").value(closeTo(expected, 0.01)))
                .andExpect(jsonPath("$.exercises[?(@.exerciseId == " + supino + ")].maxLoad.loadKg").value(contains(60.1))) // 132,5 lb = 60,1 kg > 60 kg
                .andExpect(jsonPath("$.exercises[?(@.exerciseId == " + flexao + ")].maxLoad").value(contains(nullValue())));
    }

    @Test
    void execucaoSemCargaEmNenhumaSerie_volumeDesconhecido_nuncaZero() throws Exception {
        Student ana = register("Ana SemCarga");
        long workout = createOwn(ana.token(), "Treino C", item(catalog("supino-reto-com-barra"), 2, 10));
        startExecution(ana.token(), workout);
        api.send(put("/me/workouts/" + workout + "/execution/exercises/1"), ana.token(), json("{'reps':[10,10]}")).andExpect(status().isOk());
        finish(ana.token(), workout);
        api.call(get("/me/history"), ana.token()).andExpect(jsonPath("$.items[0].volumeKg").doesNotExist())
                .andExpect(jsonPath("$.items[0].sets").value(2));
        api.call(get("/me/evolution?range=all"), ana.token()).andExpect(jsonPath("$.summary.volumeKg").doesNotExist())
                .andExpect(jsonPath("$.summary.totalSets").value(2));
    }

    @Test
    void cancelarExecucao_naoCriaConclusao_eLiberaNovoInicio() throws Exception {
        Student ana = register("Ana Cancela");
        long workout = createOwn(ana.token(), "Treino D", item(catalog("supino-reto-com-barra"), 2, 10));
        long first = startExecution(ana.token(), workout);
        saveSet(ana.token(), workout, 1, 1, "{'reps':10}");
        api.call(post("/me/workouts/" + workout + "/execution/cancel"), ana.token()).andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("CANCELLED"));
        api.call(get("/me/workouts/" + workout + "/execution"), ana.token()).andExpect(status().isNoContent());
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM workout_sessions WHERE workout_id = ?", Long.class, workout)).isZero();
        assertThat(startExecution(ana.token(), workout)).isNotEqualTo(first);
        assertThat(audit(ana.userId(), "EXECUTION_CANCELLED")).isEqualTo(1);
    }

    // ------------------------------------------------------------------ integridade histórica

    @Test
    void snapshot_editarRenomearEArquivarDepoisNaoAlteraOHistorico() throws Exception {
        Student ana = register("Ana Snapshot");
        long supino = catalog("supino-reto-com-barra");
        long custom = Api.id(api.send(post("/me/exercises"), ana.token(), json("{'name':'Meu exercício','muscleGroup':'Costas'}")).andReturn());
        String loaded = json("{'exerciseId':%d,'sets':3,'repetitions':10,'load':50,'loadUnit':'kg'}", supino);
        long workout = createOwn(ana.token(), "Treino Original", loaded + "," + item(custom, 2, 12));
        long execution = startExecution(ana.token(), workout);
        saveSet(ana.token(), workout, 1, 1, "{'reps':10,'load':50,'unit':'kg'}");
        api.call(post("/me/workouts/" + workout + "/execution/exercises/1/complete"), ana.token()).andExpect(status().isOk());
        api.send(put("/me/workouts/" + workout + "/execution/exercises/2"), ana.token(), json("{'reps':[12,12]}")).andExpect(status().isOk());
        finish(ana.token(), workout);

        // renomear treino e exercício próprio, arquivar exercício, mudar a estrutura: o snapshot preserva o passado
        api.send(put("/me/workouts/" + workout), ana.token(), json("{'name':'Treino Renomeado','exercises':[") + loaded + "," + item(custom, 2, 12) + "]}")
                .andExpect(status().isOk());
        api.send(put("/me/exercises/" + custom), ana.token(), json("{'name':'Nome novo','muscleGroup':'Costas'}")).andExpect(status().isOk());
        api.call(delete("/me/exercises/" + custom), ana.token()).andExpect(status().isNoContent());
        api.send(put("/me/workouts/" + workout), ana.token(), json("{'name':'Treino Renomeado','exercises':[")
                + json("{'exerciseId':%d,'sets':5,'repetitions':5,'load':80,'loadUnit':'kg'}", supino) + "]}")
                .andExpect(status().isOk());

        api.call(get("/me/executions/" + execution), ana.token()).andExpect(status().isOk())
                .andExpect(jsonPath("$.execution.workoutName").value("Treino Original"))
                .andExpect(jsonPath("$.execution.exercises", hasSize(2)))
                .andExpect(jsonPath("$.execution.exercises[0].prescribedSets").value(3))
                .andExpect(jsonPath("$.execution.exercises[0].prescribedLoad").value(50.0))
                .andExpect(jsonPath("$.execution.exercises[1].name").value("Meu exercício"));
        // identidade estável após renomear/arquivar; filtros
        api.call(get("/me/history?exerciseId=" + custom), ana.token()).andExpect(jsonPath("$.items", hasSize(1)));
        api.call(get("/me/history?exerciseId=" + catalog("peck-deck")), ana.token()).andExpect(jsonPath("$.items", hasSize(0)));
        api.call(get("/me/history?origin=PRESCRIBED"), ana.token()).andExpect(jsonPath("$.items", hasSize(0)));
        api.call(get("/me/history?workoutId=" + workout), ana.token()).andExpect(jsonPath("$.items", hasSize(1)));
        api.call(get("/me/history?from=2000-01-01&to=2000-01-31"), ana.token()).andExpect(jsonPath("$.items", hasSize(0)));
    }

    @Test
    void correcaoAuditada_guardaAnteriorNovoAutorMotivo_eTrilhaEImutavel() throws Exception {
        Student ana = register("Ana Corrige");
        long workout = createOwn(ana.token(), "Treino E", item(catalog("supino-reto-com-barra"), 2, 10));
        long execution = startExecution(ana.token(), workout);
        saveSet(ana.token(), workout, 1, 1, "{'reps':10,'load':40,'unit':'kg'}");
        saveSet(ana.token(), workout, 1, 2, "{'reps':10,'load':40,'unit':'kg'}");
        api.call(post("/me/workouts/" + workout + "/execution/exercises/1/complete"), ana.token()).andExpect(status().isOk());
        finish(ana.token(), workout);

        String url = "/me/executions/" + execution + "/corrections";
        api.send(post(url), ana.token(), json("{'position':1,'setNumber':2,'set':{'reps':10,'load':42.5,'unit':'kg'}}"))
                .andExpect(status().isBadRequest()); // sem motivo
        api.send(post(url), ana.token(), json("{'position':1,'setNumber':2,'set':{'reps':10,'load':42.5,'unit':'kg'},'reason':'anotei errado'}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.execution.exercises[0].sets[1].load").value(42.5))
                .andExpect(jsonPath("$.corrections", hasSize(1)))
                .andExpect(jsonPath("$.corrections[0].reason").value("anotei errado"))
                .andExpect(jsonPath("$.corrections[0].correctedByName").value("Ana Corrige"))
                .andExpect(jsonPath("$.corrections[0].previous").exists())
                .andExpect(jsonPath("$.corrections[0].next").exists());
        Map<String, Object> stored = jdbc.queryForMap("SELECT previous_value::text AS prev, new_value::text AS next, corrected_by FROM execution_corrections WHERE execution_id = ?", execution);
        assertThat((String) stored.get("prev")).contains("40");
        assertThat((String) stored.get("next")).contains("42.5");
        assertThat(((Number) stored.get("corrected_by")).longValue()).isEqualTo(ana.userId());
        // mesma correção de novo = nada mudou
        api.send(post(url), ana.token(), json("{'position':1,'setNumber':2,'set':{'reps':10,'load':42.5,'unit':'kg'},'reason':'de novo'}"))
                .andExpect(status().isConflict());
        assertThat(audit(ana.userId(), "EXECUTION_CORRECTED")).isEqualTo(1);

        // somente inclusão, inclusive por SQL direto
        assertThatThrownBy(() -> jdbc.update("UPDATE execution_corrections SET reason = 'xxx' WHERE execution_id = ?", execution))
                .hasStackTraceContaining("não podem ser alterados");
        assertThatThrownBy(() -> jdbc.update("UPDATE training_audit_events SET details = NULL WHERE subject_user_id = ?", ana.userId()))
                .hasStackTraceContaining("não podem ser alterados");
        // outro aluno não corrige
        Student bia = register("Bia Corrige");
        api.send(post(url), bia.token(), json("{'position':1,'setNumber':1,'set':{'reps':1},'reason':'hack hack'}")).andExpect(status().isNotFound());
    }

    // ------------------------------------------------------------------ compartilhamento com personal

    @Test
    void vinculo_personalNaoVeHistoricoAnteriorNemTreinosProprios_ateOAlunoAutorizar_eNuncaEdita() throws Exception {
        Student ana = register("Ana Compartilha");
        long supino = catalog("supino-reto-com-barra");
        long own = createOwn(ana.token(), "Meu treino", item(supino, 2, 10));
        startExecution(ana.token(), own);
        saveSet(ana.token(), own, 1, 1, "{'reps':10,'load':40,'unit':'kg'}");
        saveSet(ana.token(), own, 1, 2, "{'reps':10,'load':40,'unit':'kg'}");
        api.call(post("/me/workouts/" + own + "/execution/exercises/1/complete"), ana.token()).andExpect(status().isOk());
        finish(ana.token(), own);
        long ownExecution = jdbc.queryForObject("SELECT id FROM workout_executions WHERE workout_id = ?", Long.class, own);

        String personal = api.newPersonal("Paulo Personal");
        long linkId = link(personal, ana);
        api.call(get("/me/links"), ana.token()).andExpect(jsonPath("$[0].training.independentWorkouts").value(false))
                .andExpect(jsonPath("$[0].training.history").value(false))
                .andExpect(jsonPath("$[0].training.metrics").value(false))
                .andExpect(jsonPath("$[0].anamnesisHistory").value(false));

        // padrão: nada do histórico independente
        api.call(get("/students/" + linkId + "/history"), personal).andExpect(status().isOk())
                .andExpect(jsonPath("$.scope").value("OWN_PRESCRIPTIONS")).andExpect(jsonPath("$.items", hasSize(0)));
        api.call(get("/students/" + linkId + "/executions/" + ownExecution), personal).andExpect(status().isNotFound());
        api.call(get("/students/" + linkId + "/independent-workouts"), personal).andExpect(status().isOk())
                .andExpect(jsonPath("$.shared").value(false)).andExpect(jsonPath("$.workouts", hasSize(0)));
        api.call(get("/students/" + linkId + "/independent-workouts/" + own), personal).andExpect(status().isNotFound());
        api.call(get("/students/" + linkId + "/evolution?range=all"), personal).andExpect(status().isOk())
                .andExpect(jsonPath("$.trainingScope").value("OWN_PRESCRIPTIONS"))
                .andExpect(jsonPath("$.summary.completedSessions").value(0));

        // o aluno autoriza
        api.send(put("/me/links/" + linkId + "/permissions"), ana.token(), json(
                        "{'canViewMeasurements':false,'canEditMeasurements':false,'training':{'independentWorkouts':true,'history':true,'metrics':true}}"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.training.history").value(true));
        api.call(get("/students/" + linkId + "/history"), personal).andExpect(jsonPath("$.scope").value("ALL_SHARED"))
                .andExpect(jsonPath("$.items", hasSize(1))).andExpect(jsonPath("$.items[0].origin").value("INDEPENDENT"));
        api.call(get("/students/" + linkId + "/executions/" + ownExecution), personal).andExpect(status().isOk());
        api.call(get("/students/" + linkId + "/independent-workouts"), personal).andExpect(jsonPath("$.shared").value(true))
                .andExpect(jsonPath("$.workouts[0].id").value(own));
        api.call(get("/students/" + linkId + "/evolution?range=all"), personal).andExpect(jsonPath("$.trainingScope").value("ALL_SHARED"))
                .andExpect(jsonPath("$.summary.completedSessions").value(1)).andExpect(jsonPath("$.summary.volumeKg").value(800.0));
        assertThat(audit(ana.userId(), "PERMISSIONS_CHANGED")).isEqualTo(1);

        // nunca edita, exclui nem corrige o que é do aluno
        api.send(put("/workouts/" + own), personal, "{\"name\":\"Hack\",\"exercises\":[" + item(supino, 1, 1) + "]}")
                .andExpect(status().isNotFound());
        api.call(delete("/workouts/" + own), personal).andExpect(status().isNotFound());
        api.send(post("/me/executions/" + ownExecution + "/corrections"), personal,
                json("{'position':1,'setNumber':1,'set':{'reps':1},'reason':'hack hack'}")).andExpect(status().isForbidden());

        // nutricionista não tem acesso a treino
        String nutri = api.newNutritionist("Nina Nutri");
        api.call(get("/students/" + linkId + "/history"), nutri).andExpect(status().isForbidden());
    }

    @Test
    void prescrito_alunoNaoEdita_masDuplicaComoCopiaIndependente_semReferenciarBibliotecaPrivada() throws Exception {
        String personal = api.newPersonal("Paula Personal");
        Api.Created created = api.createStudent(personal, "Caio Prescrito", null);
        String caio = api.login(created.email());
        long privateEx = api.createExercise(personal, "Agachamento búlgaro do método");
        long prescribed = api.createWorkout(personal, created.linkId(), "Treino do personal", new long[][]{{privateEx, 3, 10}});

        api.call(get("/me/workouts/" + prescribed), caio).andExpect(jsonPath("$.origin").value("PRESCRIBED"))
                .andExpect(jsonPath("$.authorName").value("Paula Personal"))
                .andExpect(jsonPath("$.access.editable").value(false));
        api.send(put("/me/workouts/" + prescribed), caio, "{\"name\":\"Hack\",\"exercises\":[" + item(privateEx, 1, 1) + "]}")
                .andExpect(status().isForbidden());
        api.call(post("/me/workouts/" + prescribed + "/archive"), caio).andExpect(status().isForbidden());

        long copy = Api.id(api.send(post("/me/workouts/" + prescribed + "/duplicate"), caio, json("{'name':'Minha cópia'}"))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.origin").value("INDEPENDENT"))
                .andExpect(jsonPath("$.name").value("Minha cópia"))
                .andExpect(jsonPath("$.exercises[0].name").value("Agachamento búlgaro do método"))
                .andExpect(jsonPath("$.exercises[0].source").value("CUSTOM")).andReturn());
        long copiedExercise = jdbc.queryForObject("SELECT exercise_id FROM workout_exercises WHERE workout_id = ?", Long.class, copy);
        assertThat(copiedExercise).isNotEqualTo(privateEx);
        // original intocado
        api.call(get("/workouts/" + prescribed), personal).andExpect(jsonPath("$.name").value("Treino do personal"))
                .andExpect(jsonPath("$.exercises[0].exerciseId").value(privateEx));
    }

    // ------------------------------------------------------------------ encerramento do vínculo

    @Test
    void alunoEncerraVinculo_revogaAcessoNaHora_preservaHistorico_eReVinculoNaoRestauraPermissoes() throws Exception {
        String personal = api.newPersonal("Pedro Personal");
        Api.Created created = api.createStudent(personal, "Duda Encerra", null);
        String duda = api.login(created.email());
        long linkId = created.linkId();
        long dudaId = jdbc.queryForObject("SELECT user_id FROM students WHERE id = ?", Long.class, linkId);
        long ex = api.createExercise(personal, "Leg press");
        long prescribed = api.createWorkout(personal, linkId, "Treino prescrito", new long[][]{{ex, 2, 10}});
        startExecution(duda, prescribed);
        api.send(put("/me/workouts/" + prescribed + "/execution/exercises/1"), duda, json("{'reps':[10,10]}")).andExpect(status().isOk());
        finish(duda, prescribed);
        api.send(put("/me/links/" + linkId + "/permissions"), duda, json(
                "{'canViewMeasurements':true,'canEditMeasurements':false,'training':{'independentWorkouts':true,'history':true,'metrics':true},'anamnesisHistory':true}"))
                .andExpect(status().isOk());

        // outro aluno não encerra vínculo alheio
        Student intruso = register("Intruso");
        api.call(post("/me/links/" + linkId + "/end"), intruso.token()).andExpect(status().isNotFound());

        api.call(post("/me/links/" + linkId + "/end"), duda).andExpect(status().isNoContent());
        api.call(post("/me/links/" + linkId + "/end"), duda).andExpect(status().isNotFound()); // já encerrado
        api.call(get("/students/" + linkId + "/history"), personal).andExpect(status().isNotFound());
        api.call(get("/students/" + linkId + "/evolution"), personal).andExpect(status().isNotFound());

        // o aluno mantém o histórico e o treino (somente leitura), e pode duplicá-lo
        api.call(get("/me/history"), duda).andExpect(jsonPath("$.items", hasSize(1)))
                .andExpect(jsonPath("$.items[0].authorName").value("Pedro Personal"));
        api.call(get("/me/workouts"), duda).andExpect(jsonPath("$", hasSize(0)));
        api.call(get("/me/workouts?status=former"), duda).andExpect(jsonPath("$[0].id").value(prescribed))
                .andExpect(jsonPath("$[0].linkActive").value(false));
        api.call(get("/me/workouts/" + prescribed), duda).andExpect(jsonPath("$.access.executable").value(false));
        api.call(post("/me/workouts/" + prescribed + "/execution"), duda).andExpect(status().isNotFound());
        api.call(post("/me/workouts/" + prescribed + "/duplicate"), duda).andExpect(status().isCreated());
        assertThat(jdbc.queryForMap("SELECT active, ended_by, can_view_measurements, can_view_training_history, can_view_anamnesis_history "
                + "FROM students WHERE id = ?", linkId))
                .containsEntry("active", false).containsEntry("can_view_measurements", false)
                .containsEntry("can_view_training_history", false).containsEntry("can_view_anamnesis_history", false)
                .containsEntry("ended_by", dudaId);
        assertThat(audit(dudaId, "LINK_ENDED")).isEqualTo(1);
        // dados e autoria preservados
        assertThat(jdbc.queryForObject("SELECT author_user_id FROM workouts WHERE id = ?", Long.class, prescribed))
                .isEqualTo(jdbc.queryForObject("SELECT personal_id FROM students WHERE id = ?", Long.class, linkId));

        // re-vínculo: nenhuma permissão volta sozinha
        long request = Api.id(api.send(post("/link-requests"), personal, json("{'username':'%s'}", created.username()))
                .andExpect(status().isCreated()).andReturn());
        api.call(post("/me/link-requests/" + request + "/accept"), duda).andExpect(status().isOk());
        api.call(get("/me/links"), duda).andExpect(jsonPath("$[0].canViewMeasurements").value(false))
                .andExpect(jsonPath("$[0].training.history").value(false))
                .andExpect(jsonPath("$[0].training.metrics").value(false))
                .andExpect(jsonPath("$[0].training.independentWorkouts").value(false))
                .andExpect(jsonPath("$[0].anamnesisHistory").value(false));
        api.call(get("/students/" + linkId + "/history"), personal).andExpect(jsonPath("$.scope").value("OWN_PRESCRIPTIONS"));
    }

    @Test
    void historicoDaAnamnese_soComPermissaoEspecifica_eFiltradoPelosEscopos() throws Exception {
        String personal = api.newPersonal("Personal Revisões");
        Api.Created created = api.createStudent(personal, "Rita Revisões", null);
        String rita = api.login(created.email());
        long linkId = created.linkId();
        api.call(post("/me/anamnesis"), rita).andExpect(status().isCreated());
        long v = AnamnesisIntegrationTest.version(api.send(post("/me/anamnesis/submit"), rita,
                AnamnesisIntegrationTest.submit(0, AnamnesisIntegrationTest.ANSWERS_V1, true)).andExpect(status().isOk()).andReturn());
        String updated = AnamnesisIntegrationTest.ANSWERS_V1.replace("\"LIGHT\"", "\"HIGH\"");
        api.send(post("/me/anamnesis/submit"), rita, AnamnesisIntegrationTest.submit(v, updated, true)).andExpect(status().isOk());

        // só escopo de atividade: revisão atual sim, histórico não
        api.send(put("/me/links/" + linkId + "/permissions"), rita, json(
                "{'canViewMeasurements':false,'canEditMeasurements':false,'anamnesis':{'activity':true,'health':false,'nutrition':false}}"))
                .andExpect(status().isOk());
        api.call(get("/students/" + linkId + "/anamnesis/revisions"), personal).andExpect(status().isOk())
                .andExpect(jsonPath("$.shared").value(false)).andExpect(jsonPath("$.revisions", hasSize(0)));

        // + histórico: as duas revisões (mais recente primeiro), ainda sem saúde/nutrição
        api.send(put("/me/links/" + linkId + "/permissions"), rita, json(
                "{'canViewMeasurements':false,'canEditMeasurements':false,'anamnesis':{'activity':true,'health':false,'nutrition':false},'anamnesisHistory':true}"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.anamnesisHistory").value(true));
        api.call(get("/students/" + linkId + "/anamnesis/revisions"), personal).andExpect(status().isOk())
                .andExpect(jsonPath("$.shared").value(true))
                .andExpect(jsonPath("$.revisions", hasSize(2)))
                .andExpect(jsonPath("$.revisions[0].revisionNumber").value(2))
                .andExpect(jsonPath("$.revisions[0].activity.level").value("HIGH"))
                .andExpect(jsonPath("$.revisions[1].activity.level").value("LIGHT"))
                .andExpect(jsonPath("$.revisions[0].health").doesNotExist())
                .andExpect(jsonPath("$.revisions[0].nutrition").doesNotExist());
        // outro personal: 404
        String outro = api.newPersonal("Outro");
        api.call(get("/students/" + linkId + "/anamnesis/revisions"), outro).andExpect(status().isNotFound());
    }

    @Test
    void concorrencia_mesmaSerieEFinalizacaoEmParalelo_semDuplicarNemErro500() throws Exception {
        Student ana = register("Ana Paralela");
        long workout = createOwn(ana.token(), "Treino F", item(catalog("supino-reto-com-barra"), 1, 10));
        startExecution(ana.token(), workout);
        String setUrl = "/me/workouts/" + workout + "/execution/exercises/1/sets/1";
        java.util.concurrent.ExecutorService pool = java.util.concurrent.Executors.newFixedThreadPool(4);
        try {
            java.util.List<java.util.concurrent.Future<Integer>> saves = new java.util.ArrayList<>();
            for (int i = 0; i < 4; i++) {
                int reps = 8 + i;
                saves.add(pool.submit(() -> api.send(put(setUrl), ana.token(), json("{'reps':%d,'load':30,'unit':'kg'}", reps))
                        .andReturn().getResponse().getStatus()));
            }
            for (var f : saves) assertThat(f.get()).isEqualTo(200);
            assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM execution_sets s JOIN execution_exercises x ON x.id = s.execution_exercise_id "
                    + "JOIN workout_executions e ON e.id = x.execution_id WHERE e.workout_id = ?", Long.class, workout)).isEqualTo(1);
            api.call(post("/me/workouts/" + workout + "/execution/exercises/1/complete"), ana.token()).andExpect(status().isOk());

            UUID key = UUID.randomUUID();
            java.util.List<java.util.concurrent.Future<Integer>> finishes = new java.util.ArrayList<>();
            for (int i = 0; i < 4; i++) {
                finishes.add(pool.submit(() -> api.call(withKey(post("/me/workouts/" + workout + "/execution/finish"), key), ana.token())
                        .andReturn().getResponse().getStatus()));
            }
            java.util.List<Integer> statuses = new java.util.ArrayList<>();
            for (var f : finishes) statuses.add(f.get());
            assertThat(statuses).containsOnly(200, 201).containsOnlyOnce(201);
        } finally {
            pool.shutdownNow();
        }
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM workout_sessions WHERE workout_id = ?", Long.class, workout)).isEqualTo(1);
        assertThat(audit(ana.userId(), "EXECUTION_COMPLETED")).isEqualTo(1);
    }

    // ------------------------------------------------------------------ exportação

    @Test
    void exportacao_exigeSenha_semCredenciais_eSoDoTitular() throws Exception {
        Student ana = register("Ana Exporta");
        long workout = createOwn(ana.token(), "Treino Exportado", item(catalog("supino-reto-com-barra"), 1, 10));
        startExecution(ana.token(), workout);
        saveSet(ana.token(), workout, 1, 1, "{'reps':10,'load':20,'unit':'kg'}");
        api.call(post("/me/workouts/" + workout + "/execution/exercises/1/complete"), ana.token()).andExpect(status().isOk());
        finish(ana.token(), workout);

        api.send(post("/me/export"), ana.token(), json("{'password':'errada'}")).andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.fieldErrors.password").exists());
        api.send(post("/me/export"), ana.token(), json("{}")).andExpect(status().isBadRequest());
        MvcResult r = api.send(post("/me/export"), ana.token(), json("{'password':'stepup123'}")).andExpect(status().isOk())
                .andExpect(header().string("Content-Disposition", containsString("attachment")))
                .andExpect(header().string("Cache-Control", containsString("no-store")))
                .andExpect(jsonPath("$.format").value("stepup-export"))
                .andExpect(jsonPath("$.version").value(1))
                .andExpect(jsonPath("$.account.email").value(ana.email()))
                .andExpect(jsonPath("$.workouts[0].name").value("Treino Exportado"))
                .andExpect(jsonPath("$.executions[0].exercises[0].sets[0].loadValue").value(20.0))
                .andExpect(jsonPath("$.completions", hasSize(1)))
                .andReturn();
        String body = r.getResponse().getContentAsString();
        assertThat(body).doesNotContainIgnoringCase("password").doesNotContainIgnoringCase("hash")
                .doesNotContain("$2a$").doesNotContainIgnoringCase("token").doesNotContain("requestId");
        Map<String, Object> root = JsonPath.read(body, "$");
        assertThat(root).containsKeys("measurements", "anamnesis", "trainingLinks", "nutritionLinks", "trainingAudit", "customExercises");
        assertThat(audit(ana.userId(), "DATA_EXPORTED")).isEqualTo(1);

        String personal = api.newPersonal("Sem export");
        api.send(post("/me/export"), personal, json("{'password':'stepup123'}")).andExpect(status().isForbidden());
        api.send(post("/me/export"), "invalido", json("{'password':'stepup123'}")).andExpect(status().isUnauthorized());
    }
}

package br.com.stepup.flow;

import br.com.stepup.support.Api;
import br.com.stepup.support.IntegrationTest;
import br.com.stepup.user.UserRepository;
import com.jayway.jsonpath.JsonPath;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;

import java.util.List;
import java.util.UUID;

import static br.com.stepup.support.Api.json;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.hamcrest.Matchers.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

/** v1.2.0 / v0.1.1 — anamnese do aluno: iniciar, rascunho, retomar, concluir, atualizar, histórico, exclusão. */
@IntegrationTest
class AnamnesisIntegrationTest {

    @Autowired MockMvc mvc;
    @Autowired UserRepository users;
    @Autowired PasswordEncoder encoder;
    @Autowired JdbcTemplate jdbc;

    private Api api;
    private String personal;
    private String student;
    private long studentUserId;

    static final String ANSWERS_V1 = json("""
            {'general':{'dailyRoutine':'MOSTLY_SITTING'},
             'activity':{'level':'LIGHT','weeklyFrequency':'ONE_TWO','experience':'BEGINNER','practices':['WALKING','OTHER'],
                         'otherPractice':'  Remo  ','availableDays':3,'preferredPeriods':['EVENING']},
             'health':{'limitations':'NO','limitationsDetails':'nao deveria ficar','pastInjuries':'YES','pastInjuriesDetails':'Entorse no tornozelo em 2022'},
             'nutrition':{'mealsPerDay':4,'usualMeals':['BREAKFAST','LUNCH','DINNER'],'restrictions':['LACTOSE'],'waterIntake':'FROM_1_TO_2L'},
             'goals':{'trainingGoals':'Ganhar condicionamento','nutritionGoals':'Comer com mais regularidade','expectations':'   '}}
            """);

    @BeforeEach
    void setUp() throws Exception {
        api = new Api(mvc, users, encoder);
        personal = api.newPersonal("Personal Anamnese");
        Api.Created created = api.createStudent(personal, "Aluna Anamnese", "'weightKg':70.0,'heightCm':168.0,'goal':'WELLBEING'");
        student = api.login(created.email());
        studentUserId = ((Number) JsonPath.read(api.call(get("/auth/me"), student).andReturn().getResponse().getContentAsString(), "$.id")).longValue();
    }

    @Test
    void naoIniciada_iniciar_eIdempotente() throws Exception {
        api.call(get("/me/anamnesis"), student).andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("NOT_STARTED"))
                .andExpect(jsonPath("$.version").value(nullValue()))
                .andExpect(jsonPath("$.schemaVersion").value(1));

        api.call(post("/me/anamnesis"), student).andExpect(status().isCreated())
                .andExpect(jsonPath("$.status").value("IN_PROGRESS"))
                .andExpect(jsonPath("$.version").value(0));
        // segundo "Começar" (outro aparelho, duplo clique): mesma anamnese, 200
        api.call(post("/me/anamnesis"), student).andExpect(status().isOk()).andExpect(jsonPath("$.version").value(0));
        assertThat(count("SELECT COUNT(*) FROM anamneses WHERE user_id = ?", studentUserId)).isEqualTo(1);
    }

    @Test
    void rascunho_salvaNoServidor_retomaNaEtapa_eConflitoDeVersaoNaoSobrescreve() throws Exception {
        api.call(post("/me/anamnesis"), student).andExpect(status().isCreated());

        long v1 = version(api.send(put("/me/anamnesis/draft"), student, draft(0, "activity", ANSWERS_V1))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("IN_PROGRESS"))
                .andExpect(jsonPath("$.draft.step").value("activity"))
                .andReturn());
        assertThat(v1).isEqualTo(1);

        // "outro aparelho": novo login, retoma do servidor exatamente de onde parou (normalizado)
        String otherDevice = api.login(users.findById(studentUserId).orElseThrow().getEmail());
        api.call(get("/me/anamnesis"), otherDevice).andExpect(status().isOk())
                .andExpect(jsonPath("$.draft.step").value("activity"))
                .andExpect(jsonPath("$.draft.answers.activity.level").value("LIGHT"))
                .andExpect(jsonPath("$.draft.answers.activity.otherPractice").value("Remo"))
                // detalhe de uma resposta "não" é descartado; texto só com espaços vira ausente
                .andExpect(jsonPath("$.draft.answers.health.limitationsDetails").doesNotExist())
                .andExpect(jsonPath("$.draft.answers.health.pastInjuriesDetails").value("Entorse no tornozelo em 2022"))
                .andExpect(jsonPath("$.draft.answers.goals.expectations").doesNotExist())
                .andExpect(jsonPath("$.current").value(nullValue()));

        // autosave repetido com o mesmo conteúdo: nada muda (nem a versão)
        api.send(put("/me/anamnesis/draft"), otherDevice, draft(v1, "activity", ANSWERS_V1)).andExpect(jsonPath("$.version").value((int) v1));

        // aparelho B salva; aparelho A, com a versão antiga, recebe 409 e NÃO sobrescreve
        String changed = ANSWERS_V1.replace("\"LIGHT\"", "\"MODERATE\"");
        api.send(put("/me/anamnesis/draft"), otherDevice, draft(v1, "health", changed)).andExpect(status().isOk());
        api.send(put("/me/anamnesis/draft"), student, draft(v1, "nutrition", ANSWERS_V1.replace("\"LIGHT\"", "\"HIGH\"")))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("ANAMNESIS_VERSION_CONFLICT"));
        api.call(get("/me/anamnesis"), student)
                .andExpect(jsonPath("$.draft.answers.activity.level").value("MODERATE"))
                .andExpect(jsonPath("$.draft.step").value("health"));
    }

    @Test
    void valoresInvalidos_saoRecusados_eNadaEGravado() throws Exception {
        api.call(post("/me/anamnesis"), student);
        String tooLong = "x".repeat(501);
        // enum desconhecido, número fora da faixa, texto longo demais, etapa inexistente, sem versão
        api.send(put("/me/anamnesis/draft"), student, draft(0, "general", json("{'activity':{'level':'SUPER'}}"))).andExpect(status().isBadRequest());
        api.send(put("/me/anamnesis/draft"), student, draft(0, "general", json("{'activity':{'availableDays':9}}")))
                .andExpect(status().isBadRequest()).andExpect(jsonPath("$.fieldErrors['answers.activity.availableDays']").exists());
        api.send(put("/me/anamnesis/draft"), student, draft(0, "general", json("{'nutrition':{'mealsPerDay':0}}"))).andExpect(status().isBadRequest());
        api.send(put("/me/anamnesis/draft"), student, draft(0, "general", json("{'health':{'otherNotes':'%s'}}", "y".repeat(1001)))).andExpect(status().isBadRequest());
        api.send(put("/me/anamnesis/draft"), student, draft(0, "general", json("{'goals':{'notes':'ok','expectations':'%s'}}", tooLong)))
                .andExpect(status().isBadRequest()).andExpect(jsonPath("$.fieldErrors['answers.goals.expectations']").exists());
        api.send(put("/me/anamnesis/draft"), student, draft(0, "passo9", "{}")).andExpect(status().isBadRequest());
        api.send(put("/me/anamnesis/draft"), student, json("{'answers':{}}")).andExpect(status().isBadRequest());
        api.call(get("/me/anamnesis"), student).andExpect(jsonPath("$.version").value(0)).andExpect(jsonPath("$.draft").value(nullValue()));
    }

    @Test
    void concluir_exigeMinimoEDeclaracao_depoisAtualizar_preservaHistorico() throws Exception {
        api.call(post("/me/anamnesis"), student);

        // sem o mínimo (nível de atividade, refeições) → 400 com os campos; sem a declaração → 400
        api.send(post("/me/anamnesis/submit"), student, submit(0, json("{'general':{'dailyRoutine':'MIXED'}}"), true))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.fieldErrors['activity.level']").exists())
                .andExpect(jsonPath("$.fieldErrors['nutrition.mealsPerDay']").exists());
        api.send(post("/me/anamnesis/submit"), student, submit(0, ANSWERS_V1, false)).andExpect(status().isBadRequest());
        api.call(get("/me/anamnesis"), student).andExpect(jsonPath("$.status").value("IN_PROGRESS"));

        // conclui (com rascunho aberto, que é consumido)
        long v = version(api.send(put("/me/anamnesis/draft"), student, draft(0, "review", ANSWERS_V1)).andReturn());
        MvcResult done = api.send(post("/me/anamnesis/submit"), student, submit(v, ANSWERS_V1, true))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("COMPLETED"))
                .andExpect(jsonPath("$.revisionCount").value(1))
                .andExpect(jsonPath("$.draft").value(nullValue()))
                .andExpect(jsonPath("$.current.revisionNumber").value(1))
                .andExpect(jsonPath("$.current.submittedByName").value("Aluna Anamnese"))
                .andExpect(jsonPath("$.firstCompletedAt").isNotEmpty())
                .andReturn();
        long afterDone = version(done);
        // reenvio idêntico (duplo clique com a versão antiga): sem nova revisão, sem erro
        api.send(post("/me/anamnesis/submit"), student, submit(v, ANSWERS_V1, true)).andExpect(status().isOk())
                .andExpect(jsonPath("$.revisionCount").value(1));

        // atualizar: rascunho sobre a concluída, depois concluir de novo → UPDATED, revisão 2
        String updated = ANSWERS_V1.replace("\"mealsPerDay\":4", "\"mealsPerDay\":5").replace("\"LIGHT\"", "\"MODERATE\"");
        long v2 = version(api.send(put("/me/anamnesis/draft"), student, draft(afterDone, "nutrition", updated))
                .andExpect(jsonPath("$.status").value("COMPLETED"))
                .andExpect(jsonPath("$.draft.answers.nutrition.mealsPerDay").value(5))
                .andExpect(jsonPath("$.current.answers.nutrition.mealsPerDay").value(4)) // vigente intocada
                .andReturn());
        api.send(post("/me/anamnesis/submit"), student, submit(v2, updated, true)).andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("UPDATED"))
                .andExpect(jsonPath("$.revisionCount").value(2))
                .andExpect(jsonPath("$.current.answers.nutrition.mealsPerDay").value(5));

        // histórico: mais recente primeiro, com as seções alteradas; a revisão 1 continua com o conteúdo original
        api.call(get("/me/anamnesis/revisions"), student).andExpect(jsonPath("$", hasSize(2)))
                .andExpect(jsonPath("$[0].revisionNumber").value(2))
                .andExpect(jsonPath("$[0].changedSections", containsInAnyOrder("ACTIVITY", "NUTRITION")))
                .andExpect(jsonPath("$[1].revisionNumber").value(1))
                .andExpect(jsonPath("$[1].changedSections", containsInAnyOrder("GENERAL", "ACTIVITY", "HEALTH", "NUTRITION", "GOALS")));
        api.call(get("/me/anamnesis/revisions/1"), student).andExpect(status().isOk())
                .andExpect(jsonPath("$.answers.nutrition.mealsPerDay").value(4))
                .andExpect(jsonPath("$.answers.activity.level").value("LIGHT"));
        api.call(get("/me/anamnesis/revisions/9"), student).andExpect(status().isNotFound());

        // revisão é imutável também no banco
        assertThatThrownBy(() -> jdbc.update("UPDATE anamnesis_revisions SET revision_number = 99 WHERE revision_number = 1 "
                + "AND anamnesis_id = (SELECT id FROM anamneses WHERE user_id = ?)", studentUserId))
                .hasStackTraceContaining("somente inclusão");
    }

    @Test
    void descartarRascunho_mantemAVigente() throws Exception {
        api.call(post("/me/anamnesis"), student);
        long v = version(api.send(post("/me/anamnesis/submit"), student, submit(0, ANSWERS_V1, true)).andReturn());
        long v2 = version(api.send(put("/me/anamnesis/draft"), student, draft(v, "goals", ANSWERS_V1.replace("Ganhar", "Manter"))).andReturn());
        api.call(delete("/me/anamnesis/draft").param("expectedVersion", String.valueOf(v2)), student).andExpect(status().isOk())
                .andExpect(jsonPath("$.draft").value(nullValue()))
                .andExpect(jsonPath("$.status").value("COMPLETED"))
                .andExpect(jsonPath("$.current.answers.goals.trainingGoals").value("Ganhar condicionamento"));
    }

    @Test
    void anamnese_naoDuplicaFicha_eNaoAlteraMedidasNemTreinos() throws Exception {
        long measurementsBefore = count("SELECT COUNT(*) FROM body_measurements WHERE user_id = ?", studentUserId);
        api.call(post("/me/anamnesis"), student);
        api.send(post("/me/anamnesis/submit"), student, submit(0, ANSWERS_V1, true)).andExpect(status().isOk());

        assertThat(count("SELECT COUNT(*) FROM body_measurements WHERE user_id = ?", studentUserId)).isEqualTo(measurementsBefore);
        // peso, altura, nascimento e objetivo NÃO existem nas respostas gravadas: a fonte é a ficha
        String stored = jdbc.queryForObject("SELECT answers::text FROM anamnesis_revisions r JOIN anamneses a ON a.id = r.anamnesis_id WHERE a.user_id = ?",
                String.class, studentUserId);
        assertThat(stored).doesNotContain("weight", "height", "birth", "HYPERTROPHY", "WELLBEING");
        api.call(get("/me/profile"), student).andExpect(jsonPath("$.current.weightKg").value(70.0))
                .andExpect(jsonPath("$.goal").value("WELLBEING"));
        // um campo desconhecido no corpo (ex.: tentativa de gravar peso pela anamnese) é ignorado, nunca gravado
        long v = version(api.call(get("/me/anamnesis"), student).andReturn());
        api.send(put("/me/anamnesis/draft"), student, draft(v, "general", json("{'general':{'dailyRoutine':'MIXED','weightKg':99}}")))
                .andExpect(status().isOk()).andExpect(jsonPath("$.draft.answers.general.weightKg").doesNotExist());
        assertThat(count("SELECT COUNT(*) FROM body_measurements WHERE user_id = ?", studentUserId)).isEqualTo(measurementsBefore);
    }

    @Test
    void exclusaoAPedidoDoTitular_apagaRespostas_registraOAtendimento_ePreservaFicha() throws Exception {
        api.call(post("/me/anamnesis"), student);
        long v = version(api.send(post("/me/anamnesis/submit"), student, submit(0, ANSWERS_V1, true)).andReturn());
        api.send(put("/me/anamnesis/draft"), student, draft(v, "goals", ANSWERS_V1.replace("Ganhar", "Manter")));
        api.send(post("/me/measurements").header("Idempotency-Key", UUID.randomUUID().toString()), student,
                json("{'weightKg':71.0,'allowSameDay':true}")).andExpect(status().isCreated());

        api.call(delete("/me/anamnesis"), student).andExpect(status().isNoContent());
        api.call(delete("/me/anamnesis"), student).andExpect(status().isNoContent()); // idempotente

        api.call(get("/me/anamnesis"), student).andExpect(jsonPath("$.status").value("NOT_STARTED"));
        api.call(get("/me/anamnesis/revisions"), student).andExpect(jsonPath("$", hasSize(0)));
        assertThat(count("SELECT COUNT(*) FROM anamneses WHERE user_id = ?", studentUserId)).isZero();
        assertThat(count("SELECT COUNT(*) FROM anamnesis_erasures WHERE user_id = ? AND revisions_erased = 1", studentUserId)).isEqualTo(1);
        api.call(get("/me/profile"), student).andExpect(jsonPath("$.current.weightKg").value(71.0));
        // pode começar de novo
        api.call(post("/me/anamnesis"), student).andExpect(status().isCreated());
    }

    @Test
    void rotasDoTitular_soParaAluno_eSemIdDeOutraPessoa() throws Exception {
        String nutritionist = api.newNutritionist("Nutri X");
        for (String token : List.of(personal, nutritionist)) {
            api.call(get("/me/anamnesis"), token).andExpect(status().isForbidden());
            api.call(post("/me/anamnesis"), token).andExpect(status().isForbidden());
            api.send(post("/me/anamnesis/submit"), token, submit(0, ANSWERS_V1, true)).andExpect(status().isForbidden());
        }
        mvc.perform(get("/me/anamnesis")).andExpect(status().isUnauthorized());

        // outra aluna não alcança a anamnese desta (não há id de titular na rota) nem as revisões dela
        api.call(post("/me/anamnesis"), student);
        api.send(post("/me/anamnesis/submit"), student, submit(0, ANSWERS_V1, true));
        Api.Created other = api.createStudent(personal, "Outra Aluna", null);
        String otherToken = api.login(other.email());
        api.call(get("/me/anamnesis"), otherToken).andExpect(jsonPath("$.status").value("NOT_STARTED"));
        api.call(get("/me/anamnesis/revisions/1"), otherToken).andExpect(status().isNotFound());
        api.send(put("/me/anamnesis/draft"), otherToken, draft(1, "general", ANSWERS_V1)).andExpect(status().isNotFound());
    }

    // ---------------------------------------------------------------- helpers

    static String draft(long version, String step, String answers) {
        return "{\"expectedVersion\":" + version + ",\"step\":\"" + step + "\",\"answers\":" + answers + "}";
    }

    static String submit(long version, String answers, boolean acknowledged) {
        return "{\"expectedVersion\":" + version + ",\"answers\":" + answers + ",\"acknowledged\":" + acknowledged + "}";
    }

    static long version(MvcResult result) throws Exception {
        return ((Number) JsonPath.read(result.getResponse().getContentAsString(), "$.version")).longValue();
    }

    private long count(String sql, Object... args) {
        return jdbc.queryForObject(sql, Long.class, args);
    }
}

package br.com.stepup.flow;

import br.com.stepup.support.Api;
import br.com.stepup.support.IntegrationTest;
import br.com.stepup.user.UserRepository;
import com.jayway.jsonpath.JsonPath;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.web.servlet.MockMvc;

import java.util.List;

import static br.com.stepup.flow.AnamnesisIntegrationTest.ANSWERS_V1;
import static br.com.stepup.flow.AnamnesisIntegrationTest.submit;
import static br.com.stepup.flow.AnamnesisIntegrationTest.draft;
import static br.com.stepup.flow.AnamnesisIntegrationTest.version;
import static br.com.stepup.support.Api.json;
import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

/**
 * v1.2.0 / v0.1.1 — perfil NUTRITIONIST, vinculação aluno ↔ nutricionista (mesmo fluxo por @username) e
 * permissões por finalidade/escopo sobre a anamnese e a ficha, para nutricionista e personal.
 */
@IntegrationTest
class NutritionIntegrationTest {

    @Autowired MockMvc mvc;
    @Autowired UserRepository users;
    @Autowired PasswordEncoder encoder;

    private Api api;
    private String personal;
    private String nutri;
    private String otherNutri;
    private Api.Created ana;
    private String student;

    @BeforeEach
    void setUp() throws Exception {
        api = new Api(mvc, users, encoder);
        personal = api.newPersonal("Personal P");
        nutri = api.newNutritionist("Nutri N");
        otherNutri = api.newNutritionist("Nutri Outra");
        ana = api.createStudent(personal, "Ana Nutri", "'weightKg':64.0,'heightCm':166.0,'goal':'WELLBEING'");
        student = api.login(ana.email());
    }

    // ================================================================ perfil e autorização por papel

    @Test
    void nutricionista_autentica_temPerfilProfissionalAutodeclarado_eContaPropria() throws Exception {
        api.call(get("/auth/me"), nutri).andExpect(status().isOk()).andExpect(jsonPath("$.role").value("NUTRITIONIST"));
        api.call(get("/account"), nutri).andExpect(status().isOk())
                .andExpect(jsonPath("$.role").value("NUTRITIONIST"))
                .andExpect(jsonPath("$.summary").value(nullValue()));

        api.call(get("/nutrition/profile"), nutri).andExpect(status().isOk())
                .andExpect(jsonPath("$.name").value("Nutri N"))
                .andExpect(jsonPath("$.councilRegistration").value(nullValue()))
                .andExpect(jsonPath("$.registrationVerified").value(false));
        api.send(put("/nutrition/profile"), nutri, json("{'councilRegistration':'  CRN-3  12345 ','about':'Nutricao esportiva'}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.councilRegistration").value("CRN-3 12345"))
                .andExpect(jsonPath("$.registrationVerified").value(false)); // nunca afirmado como validado
        api.send(put("/nutrition/profile"), nutri, json("{'councilRegistration':'<script>'}")).andExpect(status().isBadRequest());
        api.send(put("/nutrition/profile"), nutri, json("{'about':'%s'}", "a".repeat(281))).andExpect(status().isBadRequest());
    }

    @Test
    void nutricionista_naoExecutaOperacoesDePersonalNemDeAluno_eViceVersa() throws Exception {
        long link = linkOf(personal, ana.username());
        for (var request : List.of(get("/students"), get("/students/" + link), get("/students/" + link + "/anamnesis"),
                get("/exercises"), get("/workouts"), get("/link-requests"), get("/me/profile"), get("/me/anamnesis"),
                get("/me/nutrition/links"))) {
            api.call(request, nutri).andExpect(status().isForbidden());
        }
        api.send(post("/students"), nutri, json("{'name':'X','email':'%s','password':'%s'}", Api.email("x"), Api.PASSWORD))
                .andExpect(status().isForbidden());
        api.send(post("/link-requests"), nutri, json("{'username':'%s'}", ana.username())).andExpect(status().isForbidden());
        api.send(post("/workouts"), nutri, json("{'studentId':%d,'name':'W','exercises':[]}", link)).andExpect(status().isForbidden());

        for (String token : List.of(personal, student)) {
            api.call(get("/nutrition/clients"), token).andExpect(status().isForbidden());
            api.call(get("/nutrition/profile"), token).andExpect(status().isForbidden());
            api.send(post("/nutrition/link-requests"), token, json("{'username':'%s'}", ana.username())).andExpect(status().isForbidden());
        }
        mvc.perform(get("/nutrition/clients")).andExpect(status().isUnauthorized());
    }

    // ================================================================ vinculação

    @Test
    void solicitar_aceitar_criaVinculoSemPermissoes_naMesmaConta_comPersonalPreservado() throws Exception {
        long request = Api.id(api.send(post("/nutrition/link-requests"), nutri, json("{'username':'@%s'}", ana.username().toUpperCase()))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.status").value("PENDING"))
                .andExpect(jsonPath("$.student.username").value(ana.username()))
                .andExpect(jsonPath("$.student.email").doesNotExist())
                .andReturn());
        api.send(post("/nutrition/link-requests"), nutri, json("{'username':'%s'}", ana.username())).andExpect(status().isConflict());

        // antes do aceite: nada de acesso
        api.call(get("/nutrition/clients"), nutri).andExpect(jsonPath("$", hasSize(0)));

        // aluno recebe na caixa de nutrição (não na de treino); o fluxo de treino não responde esta solicitação
        api.call(get("/me/nutrition/link-requests"), student).andExpect(jsonPath("$", hasSize(1)))
                .andExpect(jsonPath("$[0].nutritionist.name").value("Nutri N"))
                .andExpect(jsonPath("$[0].nutritionist.registrationVerified").value(false));
        api.call(get("/me/link-requests"), student).andExpect(jsonPath("$", hasSize(0)));
        api.call(post("/me/link-requests/" + request + "/accept"), student).andExpect(status().isNotFound());
        api.call(post("/link-requests/" + request + "/cancel"), personal).andExpect(status().isNotFound());

        long nlink = Api.id(api.call(post("/me/nutrition/link-requests/" + request + "/accept"), student).andExpect(status().isOk())
                .andExpect(jsonPath("$.permissions.canViewMeasurements").value(false))
                .andExpect(jsonPath("$.permissions.anamnesis.activity").value(false))
                .andExpect(jsonPath("$.permissions.anamnesis.health").value(false))
                .andExpect(jsonPath("$.permissions.anamnesis.nutrition").value(false))
                .andReturn());
        api.call(post("/me/nutrition/link-requests/" + request + "/accept"), student).andExpect(status().isConflict());
        api.send(post("/nutrition/link-requests"), nutri, json("{'username':'%s'}", ana.username())).andExpect(status().isConflict());

        // dois profissionais na mesma conta: personal continua com o vínculo de treino, intacto
        api.call(get("/me/links"), student).andExpect(jsonPath("$", hasSize(1)))
                .andExpect(jsonPath("$[0].canViewMeasurements").value(true))
                .andExpect(jsonPath("$[0].anamnesis.activity").value(false));
        api.call(get("/me/nutrition/links"), student).andExpect(jsonPath("$", hasSize(1))).andExpect(jsonPath("$[0].id").value((int) nlink));
        api.call(get("/students"), personal).andExpect(jsonPath("$[?(@.username == '" + ana.username() + "')]", hasSize(1)));

        // nutricionista vê o aluno, mas sem ficha e sem anamnese (nem o status)
        api.call(get("/nutrition/clients"), nutri).andExpect(jsonPath("$", hasSize(1)))
                .andExpect(jsonPath("$[0].student.name").value("Ana Nutri"))
                .andExpect(jsonPath("$[0].student.email").doesNotExist())
                .andExpect(jsonPath("$[0].anamnesisStatus").value(nullValue()));
        api.call(get("/nutrition/clients/" + nlink), nutri).andExpect(jsonPath("$.profile").value(nullValue()));
        api.call(get("/nutrition/clients/" + nlink + "/anamnesis"), nutri).andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value(nullValue()))
                .andExpect(jsonPath("$.nutrition").value(nullValue()));
    }

    @Test
    void recusar_cancelar_naoEncontrado_naoRevelamNada() throws Exception {
        long r1 = requestId(nutri, ana.username());
        api.call(post("/me/nutrition/link-requests/" + r1 + "/decline"), student).andExpect(status().isNoContent());
        api.call(get("/me/nutrition/link-requests"), student).andExpect(jsonPath("$", hasSize(0)));
        api.call(get("/nutrition/link-requests"), nutri).andExpect(jsonPath("$[?(@.id == " + r1 + ")].status").value(contains("DECLINED")));
        api.call(get("/nutrition/clients"), nutri).andExpect(jsonPath("$", hasSize(0)));

        long r2 = requestId(nutri, ana.username());
        api.call(post("/nutrition/link-requests/" + r2 + "/cancel"), otherNutri).andExpect(status().isNotFound()); // de outro
        api.call(post("/nutrition/link-requests/" + r2 + "/cancel"), nutri).andExpect(status().isOk()).andExpect(jsonPath("$.status").value("CANCELLED"));
        api.call(post("/me/nutrition/link-requests/" + r2 + "/accept"), student).andExpect(status().isConflict());

        String missing = api.send(post("/nutrition/link-requests"), nutri, json("{'username':'nao.existe.%d'}", System.nanoTime() % 10000))
                .andExpect(status().isNotFound()).andReturn().getResponse().getContentAsString();
        String personalUsername = Api.read(api.call(get("/auth/me"), personal).andReturn(), "$.username");
        String nutriUsername = Api.read(api.call(get("/auth/me"), otherNutri).andReturn(), "$.username");
        for (String username : List.of(personalUsername, nutriUsername)) {
            String body = api.send(post("/nutrition/link-requests"), nutri, json("{'username':'%s'}", username))
                    .andExpect(status().isNotFound()).andReturn().getResponse().getContentAsString();
            assertThat(JsonPath.<String>read(body, "$.message")).isEqualTo(JsonPath.<String>read(missing, "$.message"));
        }
    }

    // ================================================================ permissões por escopo

    @Test
    void escopos_controlamOQueCadaProfissionalVe_eNuncaORascunho() throws Exception {
        long nlink = accept(nutri);
        long plink = linkOf(personal, ana.username());

        // só rascunho (nunca concluído): mesmo com escopo, nenhum conteúdo sai
        api.call(post("/me/anamnesis"), student);
        api.send(put("/me/anamnesis/draft"), student, draft(0, "nutrition", ANSWERS_V1));
        setNutritionPermissions(nlink, false, false, false, true);
        api.call(get("/nutrition/clients/" + nlink + "/anamnesis"), nutri)
                .andExpect(jsonPath("$.status").value("IN_PROGRESS"))
                .andExpect(jsonPath("$.nutrition").value(nullValue()))
                .andExpect(jsonPath("$.general").value(nullValue()));

        long v = version(api.call(get("/me/anamnesis"), student).andReturn());
        api.send(post("/me/anamnesis/submit"), student, submit(v, ANSWERS_V1, true)).andExpect(status().isOk());

        // nutricionista com "alimentação": vê hábitos, objetivo nutricional e gerais; não vê saúde, atividade, objetivo de treino
        api.call(get("/nutrition/clients/" + nlink + "/anamnesis"), nutri).andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("COMPLETED"))
                .andExpect(jsonPath("$.revisionNumber").value(1))
                .andExpect(jsonPath("$.nutrition.mealsPerDay").value(4))
                .andExpect(jsonPath("$.general.dailyRoutine").value("MOSTLY_SITTING"))
                .andExpect(jsonPath("$.goals.nutritionGoals").value("Comer com mais regularidade"))
                .andExpect(jsonPath("$.goals.trainingGoals").value(nullValue()))
                .andExpect(jsonPath("$.health").value(nullValue()))
                .andExpect(jsonPath("$.activity").value(nullValue()));
        api.call(get("/nutrition/clients"), nutri).andExpect(jsonPath("$[0].anamnesisStatus").value("COMPLETED"));
        // ficha só com a permissão própria
        api.call(get("/nutrition/clients/" + nlink), nutri).andExpect(jsonPath("$.profile").value(nullValue()));
        setNutritionPermissions(nlink, true, false, false, true);
        api.call(get("/nutrition/clients/" + nlink), nutri)
                .andExpect(jsonPath("$.profile.current.weightKg").value(64.0))
                .andExpect(jsonPath("$.profile.goal").value("WELLBEING"));

        // personal: vínculo de treino NÃO dá acesso automático à anamnese (nem aos dados nutricionais)
        api.call(get("/students/" + plink + "/anamnesis"), personal).andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value(nullValue()))
                .andExpect(jsonPath("$.nutrition").value(nullValue()))
                .andExpect(jsonPath("$.activity").value(nullValue()));
        // aluno libera "atividade" para o personal (cliente antigo sem o bloco anamnesis não mexe nos escopos)
        api.send(put("/me/links/" + plink + "/permissions"), student, json("{'canViewMeasurements':true,'canEditMeasurements':true}"))
                .andExpect(jsonPath("$.anamnesis.activity").value(false));
        api.send(put("/me/links/" + plink + "/permissions"), student,
                        json("{'canViewMeasurements':true,'canEditMeasurements':true,'anamnesis':{'activity':true,'health':false,'nutrition':false}}"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.anamnesis.activity").value(true));
        api.call(get("/students/" + plink + "/anamnesis"), personal)
                .andExpect(jsonPath("$.activity.level").value("LIGHT"))
                .andExpect(jsonPath("$.goals.trainingGoals").value("Ganhar condicionamento"))
                .andExpect(jsonPath("$.goals.nutritionGoals").value(nullValue()))
                .andExpect(jsonPath("$.nutrition").value(nullValue()))
                .andExpect(jsonPath("$.health").value(nullValue()));
        // bloco anamnesis incompleto → 400 (nada implícito)
        api.send(put("/me/links/" + plink + "/permissions"), student,
                json("{'canViewMeasurements':true,'canEditMeasurements':true,'anamnesis':{'activity':true}}")).andExpect(status().isBadRequest());

        // saúde só com o escopo de saúde
        setNutritionPermissions(nlink, true, false, true, true);
        api.call(get("/nutrition/clients/" + nlink + "/anamnesis"), nutri)
                .andExpect(jsonPath("$.health.pastInjuries").value("YES"))
                .andExpect(jsonPath("$.health.pastInjuriesDetails").value("Entorse no tornozelo em 2022"));

        // revogar o escopo: deixa de ver na hora
        setNutritionPermissions(nlink, false, false, false, false);
        api.call(get("/nutrition/clients/" + nlink + "/anamnesis"), nutri)
                .andExpect(jsonPath("$.status").value(nullValue()))
                .andExpect(jsonPath("$.nutrition").value(nullValue()))
                .andExpect(jsonPath("$.health").value(nullValue()));
        api.call(get("/nutrition/clients/" + nlink), nutri).andExpect(jsonPath("$.profile").value(nullValue()));
    }

    @Test
    void revogarVinculo_encerraAcesso_eNovoAceiteVoltaSemPermissoes() throws Exception {
        long nlink = accept(nutri);
        setNutritionPermissions(nlink, true, true, true, true);

        api.call(post("/me/nutrition/links/" + nlink + "/revoke"), student).andExpect(status().isNoContent());
        api.call(get("/nutrition/clients/" + nlink), nutri).andExpect(status().isNotFound());
        api.call(get("/nutrition/clients/" + nlink + "/anamnesis"), nutri).andExpect(status().isNotFound());
        api.call(get("/nutrition/clients"), nutri).andExpect(jsonPath("$", hasSize(0)));
        api.call(get("/me/nutrition/links"), student).andExpect(jsonPath("$", hasSize(0)));
        api.call(post("/me/nutrition/links/" + nlink + "/revoke"), student).andExpect(status().isNotFound());
        // revogar o vínculo de nutrição não mexe no de treino
        api.call(get("/me/links"), student).andExpect(jsonPath("$", hasSize(1)));

        long again = accept(nutri);
        assertThat(again).isEqualTo(nlink); // mesmo par, reativado
        api.call(get("/me/nutrition/links"), student)
                .andExpect(jsonPath("$[0].permissions.canViewMeasurements").value(false))
                .andExpect(jsonPath("$[0].permissions.anamnesis.health").value(false));

        // o nutricionista também pode encerrar
        api.call(post("/nutrition/clients/" + nlink + "/end"), nutri).andExpect(status().isNoContent());
        api.call(get("/me/nutrition/links"), student).andExpect(jsonPath("$", hasSize(0)));
    }

    @Test
    void manipulacaoDeIds_naoAlcancaDadosDeOutros() throws Exception {
        long nlink = accept(nutri);
        setNutritionPermissions(nlink, true, true, true, true);
        api.call(post("/me/anamnesis"), student);
        api.send(post("/me/anamnesis/submit"), student, submit(0, ANSWERS_V1, true));

        // outra nutricionista, com o id do vínculo alheio
        api.call(get("/nutrition/clients/" + nlink), otherNutri).andExpect(status().isNotFound());
        api.call(get("/nutrition/clients/" + nlink + "/anamnesis"), otherNutri).andExpect(status().isNotFound());
        api.call(post("/nutrition/clients/" + nlink + "/end"), otherNutri).andExpect(status().isNotFound());

        // outra aluna: não responde nem altera vínculo/solicitação alheios
        Api.Created bia = api.createStudent(personal, "Bia Outra", null);
        String biaToken = api.login(bia.email());
        long pending = requestId(otherNutri, ana.username());
        api.call(post("/me/nutrition/link-requests/" + pending + "/accept"), biaToken).andExpect(status().isNotFound());
        api.send(put("/me/nutrition/links/" + nlink + "/permissions"), biaToken, permissionsJson(true, true, true, true)).andExpect(status().isNotFound());
        api.call(post("/me/nutrition/links/" + nlink + "/revoke"), biaToken).andExpect(status().isNotFound());

        // outro personal com o id do vínculo de treino alheio
        String otherPersonal = api.newPersonal("Personal Outro");
        long plink = linkOf(personal, ana.username());
        api.call(get("/students/" + plink + "/anamnesis"), otherPersonal).andExpect(status().isNotFound());

        // aluna desativada (vínculo de treino encerrado pelo personal que criou a conta) some para o nutricionista
        api.call(delete("/students/" + plink), personal).andExpect(status().isNoContent());
        api.call(get("/nutrition/clients/" + nlink), nutri).andExpect(status().isNotFound());
        api.call(get("/nutrition/clients"), nutri).andExpect(jsonPath("$", hasSize(0)));
    }

    // ================================================================ helpers

    private long requestId(String nutritionistToken, String username) throws Exception {
        return Api.id(api.send(post("/nutrition/link-requests"), nutritionistToken, json("{'username':'%s'}", username))
                .andExpect(status().isCreated()).andReturn());
    }

    private long accept(String nutritionistToken) throws Exception {
        long request = requestId(nutritionistToken, ana.username());
        return Api.id(api.call(post("/me/nutrition/link-requests/" + request + "/accept"), student).andExpect(status().isOk()).andReturn());
    }

    private void setNutritionPermissions(long link, boolean measurements, boolean activity, boolean health, boolean nutrition) throws Exception {
        api.send(put("/me/nutrition/links/" + link + "/permissions"), student, permissionsJson(measurements, activity, health, nutrition))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.permissions.canViewMeasurements").value(measurements))
                .andExpect(jsonPath("$.permissions.anamnesis.nutrition").value(nutrition));
    }

    private static String permissionsJson(boolean measurements, boolean activity, boolean health, boolean nutrition) {
        return json("{'canViewMeasurements':%s,'anamnesis':{'activity':%s,'health':%s,'nutrition':%s}}", measurements, activity, health, nutrition);
    }

    private long linkOf(String personalToken, String username) throws Exception {
        List<Integer> ids = JsonPath.read(api.call(get("/students"), personalToken).andReturn().getResponse().getContentAsString(),
                "$[?(@.username == '" + username + "')].id");
        return ids.get(0);
    }
}

package br.com.stepup.flow;

import br.com.stepup.support.Api;
import br.com.stepup.support.IntegrationTest;
import br.com.stepup.user.UserRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.web.servlet.MockMvc;

import static br.com.stepup.support.Api.json;
import static org.hamcrest.Matchers.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

/** v0.1.8 — @username e vinculação de conta de aluno existente (sem segunda conta). */
@IntegrationTest
class LinkIntegrationTest {

    @Autowired MockMvc mvc;
    @Autowired UserRepository users;
    @Autowired PasswordEncoder encoder;

    private Api api;
    private String personalA;
    private String personalB;

    @BeforeEach
    void setUp() throws Exception {
        api = new Api(mvc, users, encoder);
        personalA = api.newPersonal("Personal A");
        personalB = api.newPersonal("Personal B");
    }

    @Test
    void username_unicoNormalizadoEValidado() throws Exception {
        String chosen = "ana.c" + System.nanoTime() % 100000;
        api.createStudent(personalA, "Ana Costa", json("'username':'@%s'", chosen.toUpperCase()));
        // mesmo username (com outra caixa) → 409
        api.send(post("/students"), personalA, json("{'name':'Outra','email':'%s','password':'%s','username':'%s'}",
                Api.email("x"), Api.PASSWORD, chosen)).andExpect(status().isConflict());
        // formato inválido e reservado → 400, nada é criado
        for (String bad : new String[]{"a", "com espaço", "admin", "stepup.fake", "-ana"}) {
            api.send(post("/students"), personalA, json("{'name':'Outra','email':'%s','password':'%s','username':'%s'}",
                    Api.email("x"), Api.PASSWORD, bad)).andExpect(status().isBadRequest());
        }
        // gerado a partir do nome quando não informado, sem colidir
        Api.Created one = api.createStudent(personalA, "Lucas Prado Teste", null);
        Api.Created two = api.createStudent(personalA, "Lucas Prado Teste", null);
        org.assertj.core.api.Assertions.assertThat(one.username()).startsWith("lucas.teste");
        org.assertj.core.api.Assertions.assertThat(two.username()).isNotEqualTo(one.username());
    }

    @Test
    void solicitar_aceitar_vinculaSemSegundaConta_eSemPermissaoNaFicha() throws Exception {
        Api.Created maria = api.createStudent(personalA, "Maria Lopes", null);
        String student = api.login(maria.email());
        long workoutA = api.createWorkout(personalA, maria.linkId(), "Treino do A", new long[][]{{api.createExercise(personalA, "Agachamento"), 3, 10}});

        long request = Api.id(api.send(post("/link-requests"), personalB, json("{'username':'@%s'}", maria.username().toUpperCase()))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.status").value("PENDING"))
                .andExpect(jsonPath("$.student.username").value(maria.username()))
                .andExpect(jsonPath("$.student.email").doesNotExist())
                .andReturn());
        // duplicata pendente → 409
        api.send(post("/link-requests"), personalB, json("{'username':'%s'}", maria.username())).andExpect(status().isConflict());

        api.call(get("/me/link-requests"), student)
                .andExpect(jsonPath("$", hasSize(1)))
                .andExpect(jsonPath("$[0].personal.name").value("Personal B"));

        api.call(post("/me/link-requests/" + request + "/accept"), student).andExpect(status().isOk())
                .andExpect(jsonPath("$.origin").value("LINKED"))
                .andExpect(jsonPath("$.canViewMeasurements").value(false))
                .andExpect(jsonPath("$.canEditMeasurements").value(false));

        // mesma conta, dois vínculos; o B vê a aluna na lista dele, sem acesso à ficha
        api.call(get("/students"), personalB).andExpect(jsonPath("$[?(@.username == '" + maria.username() + "')]", hasSize(1)));
        long linkB = linkOf(personalB, maria.username());
        api.call(get("/students/" + linkB + "/measurements"), personalB).andExpect(status().isForbidden());
        // conta é da aluna: o personal que só vinculou não muda nome, e-mail nem senha
        api.send(put("/students/" + linkB), personalB, json("{'name':'Tomada','email':'%s','password':'outra-senha-123'}", maria.email()))
                .andExpect(status().isForbidden());
        api.login(maria.email());
        api.call(get("/me/links"), student).andExpect(jsonPath("$", hasSize(2)));

        // a aluna vê treinos dos dois personais
        long workoutB = api.createWorkout(personalB, linkB, "Treino do B", new long[][]{{api.createExercise(personalB, "Remada"), 3, 12}});
        api.call(get("/me/workouts"), student).andExpect(jsonPath("$[*].id", containsInAnyOrder((int) workoutA, (int) workoutB)));
        // já vinculado → 409; aceitar de novo → 409
        api.send(post("/link-requests"), personalB, json("{'username':'%s'}", maria.username())).andExpect(status().isConflict());
        api.call(post("/me/link-requests/" + request + "/accept"), student).andExpect(status().isConflict());
    }

    @Test
    void recusar_cancelar_eNaoEncontrado_naoRevelamNada() throws Exception {
        Api.Created joao = api.createStudent(personalA, "Joao Pires", null);
        String student = api.login(joao.email());

        long r1 = Api.id(api.send(post("/link-requests"), personalB, json("{'username':'%s'}", joao.username())).andReturn());
        api.call(post("/me/link-requests/" + r1 + "/decline"), student).andExpect(status().isNoContent());
        api.call(get("/me/link-requests"), student).andExpect(jsonPath("$", hasSize(0)));
        api.call(get("/link-requests"), personalB).andExpect(jsonPath("$[?(@.id == " + r1 + ")].status").value(contains("DECLINED")));
        api.call(get("/students"), personalB).andExpect(jsonPath("$[?(@.username == '" + joao.username() + "')]", hasSize(0)));

        // nova solicitação depois da recusa é permitida; o personal cancela; aceitar cancelada → 409
        long r2 = Api.id(api.send(post("/link-requests"), personalB, json("{'username':'%s'}", joao.username())).andExpect(status().isCreated()).andReturn());
        api.call(post("/link-requests/" + r2 + "/cancel"), personalB).andExpect(status().isOk()).andExpect(jsonPath("$.status").value("CANCELLED"));
        api.call(post("/me/link-requests/" + r2 + "/accept"), student).andExpect(status().isConflict());
        api.call(post("/link-requests/" + r2 + "/cancel"), personalB).andExpect(status().isConflict());

        // não encontrado: mesma resposta para username inexistente e para conta de personal
        String missing = api.send(post("/link-requests"), personalB, json("{'username':'nao.existe.%d'}", System.nanoTime() % 10000))
                .andExpect(status().isNotFound()).andReturn().getResponse().getContentAsString();
        String personalUsername = Api.read(api.call(get("/auth/me"), personalA).andReturn(), "$.username");
        String asPersonal = api.send(post("/link-requests"), personalB, json("{'username':'%s'}", personalUsername))
                .andExpect(status().isNotFound()).andReturn().getResponse().getContentAsString();
        org.assertj.core.api.Assertions.assertThat(Api.<String>read(api.call(get("/auth/me"), personalA).andReturn(), "$.username")).isNotBlank();
        org.assertj.core.api.Assertions.assertThat(com.jayway.jsonpath.JsonPath.<String>read(missing, "$.message"))
                .isEqualTo(com.jayway.jsonpath.JsonPath.<String>read(asPersonal, "$.message"));
    }

    @Test
    void acessoIndevido_outroAlunoNaoResponde_personalNaoCancelaAlheia_alunoNaoSolicita() throws Exception {
        Api.Created a = api.createStudent(personalA, "Ana Teles", null);
        Api.Created b = api.createStudent(personalA, "Beto Teles", null);
        long request = Api.id(api.send(post("/link-requests"), personalB, json("{'username':'%s'}", a.username())).andReturn());

        String otherStudent = api.login(b.email());
        api.call(post("/me/link-requests/" + request + "/accept"), otherStudent).andExpect(status().isNotFound());
        api.call(post("/link-requests/" + request + "/cancel"), personalA).andExpect(status().isNotFound());
        api.send(post("/link-requests"), otherStudent, json("{'username':'%s'}", a.username())).andExpect(status().isForbidden());
        api.call(get("/me/link-requests"), personalA).andExpect(status().isForbidden());
    }

    @Test
    void encerrarVinculoLinked_naoDesativaAConta_eCreatedSemOutrosVinculosDesativa() throws Exception {
        Api.Created c = api.createStudent(personalA, "Clara Neves", null);
        String student = api.login(c.email());
        long request = Api.id(api.send(post("/link-requests"), personalB, json("{'username':'%s'}", c.username())).andReturn());
        api.call(post("/me/link-requests/" + request + "/accept"), student).andExpect(status().isOk());
        long linkB = linkOf(personalB, c.username());

        // B encerra o vínculo LINKED: a conta continua ativa (tem outro vínculo e não foi criada pelo B)
        api.call(delete("/students/" + linkB), personalB).andExpect(status().isNoContent());
        api.call(get("/me/links"), student).andExpect(status().isOk()).andExpect(jsonPath("$", hasSize(1)));
        // A (criador) encerra: sem outros vínculos ativos → login desativado (comportamento original)
        api.call(delete("/students/" + c.linkId()), personalA).andExpect(status().isNoContent());
        api.call(get("/me/links"), student).andExpect(status().isUnauthorized());
    }

    private long linkOf(String personalToken, String username) throws Exception {
        net.minidev.json.JSONArray ids = Api.read(api.call(get("/students"), personalToken).andReturn(),
                "$[?(@.username == '" + username + "')].id");
        return ((Number) ids.get(0)).longValue();
    }
}

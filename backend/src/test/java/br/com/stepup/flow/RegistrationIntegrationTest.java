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
import org.springframework.test.web.servlet.ResultActions;

import java.util.UUID;

import static br.com.stepup.support.Api.json;
import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

/** v1.1.2 — cadastro público (POST /auth/register): validação, unicidade, hash, papéis permitidos e acesso. */
@IntegrationTest
class RegistrationIntegrationTest {

    @Autowired MockMvc mvc;
    @Autowired UserRepository users;
    @Autowired PasswordEncoder encoder;
    @Autowired JdbcTemplate jdbc;

    private Api api;

    @BeforeEach
    void setUp() {
        api = new Api(mvc, users, encoder);
    }

    private ResultActions register(String body) throws Exception {
        return mvc.perform(post("/auth/register").contentType(MediaType.APPLICATION_JSON).content(body));
    }

    private static String body(String name, String email, String username, String password, String confirmation, String type) {
        return json("{'name':'%s','email':'%s','username':'%s','password':'%s','passwordConfirmation':'%s','accountType':'%s'}",
                name, email, username, password, confirmation, type);
    }

    private static String unique(String prefix) {
        return prefix + UUID.randomUUID().toString().substring(0, 6);
    }

    @Test
    void aluno_seCadastra_recebeSessao_temFichaVazia_eAcessaSoRotasDeAluno() throws Exception {
        String email = Api.email("novo");
        String username = unique("ana.nova");
        String token = Api.read(register(body("Ana Nova", "  " + email.toUpperCase() + " ", "@" + username.toUpperCase(), "senhaForte1", "senhaForte1", "STUDENT"))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.token").isNotEmpty())
                .andExpect(jsonPath("$.user.role").value("STUDENT"))
                .andExpect(jsonPath("$.user.email").value(email))
                .andExpect(jsonPath("$.user.username").value(username))
                .andExpect(jsonPath("$.password").doesNotExist())
                .andExpect(jsonPath("$.user.passwordHash").doesNotExist())
                .andReturn(), "$.token");

        // senha com hash BCrypt, nunca em texto puro
        String hash = jdbc.queryForObject("SELECT password_hash FROM users WHERE email = ?", String.class, email);
        assertThat(hash).startsWith("$2").doesNotContain("senhaForte1");
        assertThat(encoder.matches("senhaForte1", hash)).isTrue();

        // conta persistida: login pelo fluxo existente, perfil e rotas de aluno
        String login = api.login(email, "senhaForte1");
        assertThat(login).isNotBlank();
        api.call(get("/me/profile"), token).andExpect(status().isOk()).andExpect(jsonPath("$.name").value("Ana Nova"))
                .andExpect(jsonPath("$.current.weightKg").value(nullValue()));
        api.call(get("/me/workouts"), token).andExpect(status().isOk()).andExpect(jsonPath("$", hasSize(0)));
        api.call(get("/me/link-requests"), token).andExpect(status().isOk());
        api.call(get("/students"), token).andExpect(status().isForbidden());
        assertThat(jdbc.queryForObject("SELECT count(*) FROM student_profiles sp JOIN users u ON u.id = sp.user_id WHERE u.email = ?", Long.class, email)).isEqualTo(1);
    }

    @Test
    void personal_seCadastra_acessaDashboard_eCadastraAluno_masNaoRotasDeAluno() throws Exception {
        String token = Api.read(register(body("Paulo Treinador", Api.email("personal-novo"), unique("paulo.t"), "treino2026", "treino2026", "PERSONAL"))
                .andExpect(status().isCreated()).andExpect(jsonPath("$.user.role").value("PERSONAL")).andReturn(), "$.token");
        api.call(get("/students"), token).andExpect(status().isOk()).andExpect(jsonPath("$", hasSize(0)));
        api.call(get("/account"), token).andExpect(status().isOk()).andExpect(jsonPath("$.summary.activeStudents").value(0));
        api.createStudent(token, "Aluno do Paulo", null);
        api.call(get("/me/profile"), token).andExpect(status().isForbidden());
    }

    @Test
    void emailEUsernameDuplicados_409PorCampo_eNadaECriado() throws Exception {
        String email = Api.email("dup");
        String username = unique("dup.user");
        register(body("Primeiro", email, username, "senhaForte1", "senhaForte1", "STUDENT")).andExpect(status().isCreated());
        long before = users.count();

        register(body("Outro", email.toUpperCase(), unique("outro"), "senhaForte1", "senhaForte1", "PERSONAL"))
                .andExpect(status().isConflict()).andExpect(jsonPath("$.fieldErrors.email").exists());
        register(body("Outro", Api.email("x"), username.toUpperCase(), "senhaForte1", "senhaForte1", "STUDENT"))
                .andExpect(status().isConflict()).andExpect(jsonPath("$.fieldErrors.username").exists());
        // envio repetido idêntico (duplo clique depois do sucesso): 409, sem segunda conta
        register(body("Primeiro", email, username, "senhaForte1", "senhaForte1", "STUDENT")).andExpect(status().isConflict());
        assertThat(users.count()).isEqualTo(before);
    }

    @Test
    void validacoes_senhaFracaConfirmacaoDiferenteCamposInvalidos_400() throws Exception {
        String e = Api.email("val");
        register(body("Ana", e, unique("ana.v"), "curta1", "curta1", "STUDENT")).andExpect(status().isBadRequest()).andExpect(jsonPath("$.fieldErrors.password").exists());
        register(body("Ana", e, unique("ana.v"), "somenteletras", "somenteletras", "STUDENT")).andExpect(status().isBadRequest()).andExpect(jsonPath("$.fieldErrors.password").exists());
        register(body("Ana", e, unique("ana.v"), "12345678", "12345678", "STUDENT")).andExpect(status().isBadRequest());
        register(body("Ana", e, unique("ana.v"), "senhaForte1", "senhaForte2", "STUDENT")).andExpect(status().isBadRequest()).andExpect(jsonPath("$.fieldErrors.passwordConfirmation").exists());
        register(body("Ana", "nao-e-email", unique("ana.v"), "senhaForte1", "senhaForte1", "STUDENT")).andExpect(status().isBadRequest()).andExpect(jsonPath("$.fieldErrors.email").exists());
        register(body("A", e, unique("ana.v"), "senhaForte1", "senhaForte1", "STUDENT")).andExpect(status().isBadRequest()).andExpect(jsonPath("$.fieldErrors.name").exists());
        for (String bad : new String[]{"ab", "com espaço", "admin", "stepup.oficial", ".ana"}) {
            register(body("Ana", e, bad, "senhaForte1", "senhaForte1", "STUDENT")).andExpect(status().isBadRequest()).andExpect(jsonPath("$.fieldErrors.username").exists());
        }
        register(json("{'name':'Ana','email':'%s','username':'%s','password':'senhaForte1','passwordConfirmation':'senhaForte1'}", e, unique("ana.v")))
                .andExpect(status().isBadRequest()).andExpect(jsonPath("$.fieldErrors.accountType").exists());
        assertThat(users.existsByEmail(e)).isFalse();
    }

    @Test
    void naoHaEscaladaDePrivilegio_papeisForaDaListaSaoRecusados_eCampoRoleEIgnorado() throws Exception {
        for (String type : new String[]{"ADMIN", "NUTRITIONIST", "personal ", ""}) {
            register(body("Mal", Api.email("esc"), unique("mal"), "senhaForte1", "senhaForte1", type)).andExpect(status().isBadRequest());
        }
        String email = Api.email("esc");
        register(json("{'name':'Mal','email':'%s','username':'%s','password':'senhaForte1','passwordConfirmation':'senhaForte1','accountType':'STUDENT','role':'PERSONAL'}",
                email, unique("mal"))).andExpect(status().isCreated()).andExpect(jsonPath("$.user.role").value("STUDENT"));
        assertThat(jdbc.queryForObject("SELECT role FROM users WHERE email = ?", String.class, email)).isEqualTo("STUDENT");
    }

    @Test
    void credenciaisErradas_continuamComAMesmaMensagem_eCadastroNaoExigeToken() throws Exception {
        String email = Api.email("login");
        register(body("Lia", email, unique("lia"), "senhaForte1", "senhaForte1", "STUDENT")).andExpect(status().isCreated());
        mvc.perform(post("/auth/login").contentType(MediaType.APPLICATION_JSON).content(json("{'email':'%s','password':'errada123'}", email)))
                .andExpect(status().isUnauthorized()).andExpect(jsonPath("$.message").value("E-mail ou senha inválidos"));
        // GET em /auth/register não é rota pública de leitura
        mvc.perform(get("/auth/register")).andExpect(status().is(anyOf(is(401), is(405))));
    }
}

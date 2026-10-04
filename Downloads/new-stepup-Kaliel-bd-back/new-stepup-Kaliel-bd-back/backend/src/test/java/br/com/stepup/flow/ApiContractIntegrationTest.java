package br.com.stepup.flow;

import br.com.stepup.support.IntegrationTest;
import br.com.stepup.user.Role;
import br.com.stepup.user.User;
import br.com.stepup.user.UserRepository;
import com.jayway.jsonpath.JsonPath;
import com.nimbusds.jose.jwk.source.ImmutableSecret;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.oauth2.jose.jws.MacAlgorithm;
import org.springframework.security.oauth2.jwt.JwsHeader;
import org.springframework.security.oauth2.jwt.JwtClaimsSet;
import org.springframework.security.oauth2.jwt.JwtEncoder;
import org.springframework.security.oauth2.jwt.JwtEncoderParameters;
import org.springframework.security.oauth2.jwt.NimbusJwtEncoder;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

import javax.crypto.spec.SecretKeySpec;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.util.UUID;

import static org.hamcrest.Matchers.hasSize;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Lacunas encontradas na auditoria dos STEPs 02/04/10/13: erros de entrada que viravam 500,
 * validação do JWT (expirado / outra chave / usuário inexistente), CRUD de exercícios e o
 * endpoint de referência do plano GET /students/{id}/workouts.
 */
@IntegrationTest
class ApiContractIntegrationTest {

    private static final String PASSWORD = "senha-forte-123";

    @Autowired MockMvc mvc;
    @Autowired UserRepository users;
    @Autowired PasswordEncoder passwordEncoder;
    @Autowired JwtEncoder jwtEncoder;

    private String personal;
    private String otherPersonal;
    private long personalId;

    @BeforeEach
    void setUp() throws Exception {
        String email = email("p");
        personalId = users.save(new User("Personal", email, passwordEncoder.encode(PASSWORD), Role.PERSONAL)).getId();
        personal = login(email);
        String other = email("o");
        users.save(new User("Outro", other, passwordEncoder.encode(PASSWORD), Role.PERSONAL));
        otherPersonal = login(other);
    }

    // ================================================================ STEP-02: erros de entrada != 500

    @Test
    void contentTypeNaoSuportado_retorna415NoFormatoPadrao() throws Exception {
        call(post("/exercises").contentType(MediaType.TEXT_PLAIN).content("x"), personal)
                .andExpect(status().isUnsupportedMediaType())
                .andExpect(jsonPath("$.status").value(415))
                .andExpect(jsonPath("$.path").value("/exercises"));
    }

    @Test
    void metodoErradoNoLogin_retorna405ENao401() throws Exception {
        mvc.perform(get("/auth/login")).andExpect(status().isMethodNotAllowed());
    }

    // ================================================================ STEP-04: validação do JWT

    @Test
    void login_camposVazios_retorna400ComCampos() throws Exception {
        mvc.perform(post("/auth/login").contentType(MediaType.APPLICATION_JSON).content("{\"email\":\"\",\"password\":\"\"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.fieldErrors.email").exists())
                .andExpect(jsonPath("$.fieldErrors.password").exists());
    }

    @Test
    void tokenExpirado_retorna401() throws Exception {
        Instant past = Instant.now().minus(Duration.ofHours(2));
        String expired = sign(jwtEncoder, claims(personalId).issuedAt(past).expiresAt(past.plusSeconds(60)).build());

        call(get("/auth/me"), expired).andExpect(status().isUnauthorized());
    }

    @Test
    void tokenAssinadoComOutraChave_retorna401() throws Exception {
        JwtEncoder forger = new NimbusJwtEncoder(new ImmutableSecret<>(new SecretKeySpec(
                "outra-chave-que-nao-e-a-do-servidor-0123456789".getBytes(StandardCharsets.UTF_8), "HmacSHA256")));
        String forged = sign(forger, claims(personalId).build());

        call(get("/auth/me"), forged).andExpect(status().isUnauthorized());
    }

    @Test
    void tokenValidoDeUsuarioInexistente_retorna401() throws Exception {
        call(get("/auth/me"), sign(jwtEncoder, claims(987_654_321L).build())).andExpect(status().isUnauthorized());
    }

    // ================================================================ STEP-10: exercícios

    @Test
    void exercicio_atualizaEValidaCampos() throws Exception {
        long id = id(call(post("/exercises").contentType(MediaType.APPLICATION_JSON)
                .content("{\"name\":\"Supino\",\"muscleGroup\":\"Peito\",\"description\":\"Barra\"}"), personal)
                .andExpect(status().isCreated()).andReturn());

        call(put("/exercises/" + id).contentType(MediaType.APPLICATION_JSON)
                .content("{\"name\":\" Supino inclinado \",\"muscleGroup\":\"\"}"), personal)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.name").value("Supino inclinado"))
                .andExpect(jsonPath("$.muscleGroup").doesNotExist())
                .andExpect(jsonPath("$.description").doesNotExist());
        call(get("/exercises"), personal)
                .andExpect(jsonPath("$[?(@.id == " + id + ")].name").value("Supino inclinado"));

        call(put("/exercises/" + id).contentType(MediaType.APPLICATION_JSON).content("{\"name\":\" \"}"), personal)
                .andExpect(status().isBadRequest()).andExpect(jsonPath("$.fieldErrors.name").exists());
        call(post("/exercises").contentType(MediaType.APPLICATION_JSON)
                .content("{\"name\":\"" + "x".repeat(121) + "\",\"muscleGroup\":\"" + "y".repeat(61) + "\"}"), personal)
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.fieldErrors.name").exists())
                .andExpect(jsonPath("$.fieldErrors.muscleGroup").exists());
        call(get("/exercises"), otherPersonal).andExpect(jsonPath("$[?(@.id == " + id + ")]").isEmpty());
    }

    // ================================================================ STEP-13/15: GET /students/{id}/workouts

    @Test
    void treinosDoAluno_listaPorAluno_404ParaAlunoDeOutroPersonalOuInexistente() throws Exception {
        String studentEmail = email("aluno");
        long studentId = id(call(post("/students").contentType(MediaType.APPLICATION_JSON)
                .content("{\"name\":\"Ana\",\"email\":\"%s\",\"password\":\"%s\"}".formatted(studentEmail, PASSWORD)), personal)
                .andExpect(status().isCreated()).andReturn());
        long exerciseId = id(call(post("/exercises").contentType(MediaType.APPLICATION_JSON)
                .content("{\"name\":\"Remada\"}"), personal).andReturn());
        long workoutId = id(call(post("/workouts").contentType(MediaType.APPLICATION_JSON)
                .content("{\"studentId\":%d,\"name\":\"Treino A\",\"exercises\":[{\"exerciseId\":%d,\"sets\":3,\"repetitions\":12}]}"
                        .formatted(studentId, exerciseId)), personal)
                .andExpect(status().isCreated()).andReturn());

        call(get("/students/" + studentId + "/workouts"), personal)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(1)))
                .andExpect(jsonPath("$[0].id").value(workoutId))
                .andExpect(jsonPath("$[0].studentName").value("Ana"));

        call(get("/students/" + studentId + "/workouts"), otherPersonal).andExpect(status().isNotFound());
        call(get("/students/999999999/workouts"), personal).andExpect(status().isNotFound());
        call(get("/students/" + studentId + "/workouts"), login(studentEmail)).andExpect(status().isForbidden());
        mvc.perform(get("/students/" + studentId + "/workouts")).andExpect(status().isUnauthorized());
    }

    // ================================================================ helpers

    private JwtClaimsSet.Builder claims(long subject) {
        Instant now = Instant.now();
        return JwtClaimsSet.builder().issuer("stepup").subject(Long.toString(subject))
                .issuedAt(now).expiresAt(now.plusSeconds(600));
    }

    private static String sign(JwtEncoder encoder, JwtClaimsSet claims) {
        return encoder.encode(JwtEncoderParameters.from(JwsHeader.with(MacAlgorithm.HS256).build(), claims)).getTokenValue();
    }

    private ResultActions call(MockHttpServletRequestBuilder request, String token) throws Exception {
        return mvc.perform(request.header(HttpHeaders.AUTHORIZATION, "Bearer " + token));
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

    private static String email(String prefix) {
        return prefix + "-" + UUID.randomUUID().toString().substring(0, 8) + "@test.dev";
    }
}

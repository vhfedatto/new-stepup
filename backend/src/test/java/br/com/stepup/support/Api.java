package br.com.stepup.support;

import br.com.stepup.user.Role;
import br.com.stepup.user.User;
import br.com.stepup.user.UserRepository;
import com.jayway.jsonpath.JsonPath;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

import java.util.UUID;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** Helpers HTTP dos testes de integração da v0.1.8 (só pela API, com segurança real). */
public class Api {

    public static final String PASSWORD = "senha-forte-123";

    private final MockMvc mvc;
    private final UserRepository users;
    private final PasswordEncoder encoder;

    public Api(MockMvc mvc, UserRepository users, PasswordEncoder encoder) {
        this.mvc = mvc;
        this.users = users;
        this.encoder = encoder;
    }

    /** Personal não tem cadastro pela API: é criado direto no banco (como o seed). Devolve o token. */
    public String newPersonal(String name) throws Exception {
        String email = email("personal");
        users.save(new User(name, email, encoder.encode(PASSWORD), Role.PERSONAL));
        return login(email);
    }

    /** v0.1.1 — nutricionista: como o personal, não tem cadastro pela API (criado direto no banco). Devolve o token. */
    public String newNutritionist(String name) throws Exception {
        String email = email("nutri");
        users.save(new User(name, email, encoder.encode(PASSWORD), Role.NUTRITIONIST));
        return login(email);
    }

    public String login(String email) throws Exception {
        return login(email, PASSWORD);
    }

    public String login(String email, String password) throws Exception {
        MvcResult result = mvc.perform(post("/auth/login").contentType(MediaType.APPLICATION_JSON)
                        .content(json("{'email':'%s','password':'%s'}", email, password)))
                .andExpect(status().isOk()).andReturn();
        return JsonPath.read(result.getResponse().getContentAsString(), "$.token");
    }

    public ResultActions call(MockHttpServletRequestBuilder request, String token) throws Exception {
        return mvc.perform(request.header(HttpHeaders.AUTHORIZATION, "Bearer " + token));
    }

    public ResultActions send(MockHttpServletRequestBuilder request, String token, String body) throws Exception {
        return call(request.contentType(MediaType.APPLICATION_JSON).content(body), token);
    }

    /** Aluno criado pelo personal. Devolve {linkId, email, username}. */
    public Created createStudent(String personalToken, String name, String extraJson) throws Exception {
        String email = email("aluno");
        String body = json("{'name':'%s','email':'%s','password':'%s'" + (extraJson == null ? "" : "," + extraJson) + "}",
                name, email, PASSWORD);
        MvcResult r = send(post("/students"), personalToken, body).andExpect(status().isCreated()).andReturn();
        String content = r.getResponse().getContentAsString();
        return new Created(id(r), email, JsonPath.read(content, "$.username"));
    }

    public record Created(long linkId, String email, String username) {
    }

    public long createExercise(String token, String name) throws Exception {
        return id(send(post("/exercises"), token, json("{'name':'%s','muscleGroup':'Pernas'}", name))
                .andExpect(status().isCreated()).andReturn());
    }

    /** Treino com itens (exerciseId, sets, reps). */
    public long createWorkout(String token, long linkId, String name, long[][] items) throws Exception {
        StringBuilder list = new StringBuilder();
        for (long[] item : items) {
            if (!list.isEmpty()) list.append(',');
            list.append(json("{'exerciseId':%d,'sets':%d,'repetitions':%d,'restSeconds':60}", item[0], item[1], item[2]));
        }
        return id(send(post("/workouts"), token, json("{'studentId':%d,'name':'%s','exercises':[", linkId, name) + list + "]}")
                .andExpect(status().isCreated()).andReturn());
    }

    public ResultActions recordExercise(String studentToken, long workoutId, int position, String repsJson) throws Exception {
        return send(put("/me/workouts/" + workoutId + "/execution/exercises/" + position), studentToken,
                json("{'reps':%s}", repsJson));
    }

    public static MockHttpServletRequestBuilder withKey(MockHttpServletRequestBuilder request, UUID key) {
        return request.header("Idempotency-Key", key.toString());
    }

    public static long id(MvcResult result) throws Exception {
        return ((Number) JsonPath.read(result.getResponse().getContentAsString(), "$.id")).longValue();
    }

    public static <T> T read(MvcResult result, String path) throws Exception {
        return JsonPath.read(result.getResponse().getContentAsString(), path);
    }

    /** JSON com aspas simples para legibilidade. */
    public static String json(String template, Object... args) {
        return String.format(template, args).replace('\'', '"');
    }

    public static String email(String prefix) {
        return prefix + "-" + UUID.randomUUID().toString().substring(0, 8) + "@test.dev";
    }
}

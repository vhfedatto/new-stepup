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
import static org.hamcrest.Matchers.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

/** v0.1.8 — dashboards de evolução: só dados reais, períodos, vazios e isolamento. */
@IntegrationTest
class EvolutionIntegrationTest {

    @Autowired MockMvc mvc;
    @Autowired UserRepository users;
    @Autowired PasswordEncoder encoder;
    @Autowired JdbcTemplate jdbc;

    private Api api;
    private String personal;
    private String student;
    private Api.Created created;
    private long workout;

    @BeforeEach
    void setUp() throws Exception {
        api = new Api(mvc, users, encoder);
        personal = api.newPersonal("Personal");
        created = api.createStudent(personal, "Bea Fernandes", null);
        student = api.login(created.email());
        long squat = api.createExercise(personal, "Agachamento livre");
        workout = api.createWorkout(personal, created.linkId(), "Treino A", new long[][]{{squat, 3, 12}});
    }

    @Test
    void semDados_mostraZerosEVazios_semInventarValores() throws Exception {
        api.call(get("/me/evolution?range=30d"), student).andExpect(status().isOk())
                .andExpect(jsonPath("$.summary.completedSessions").value(0))
                .andExpect(jsonPath("$.summary.totalCompletedSessions").value(0))
                .andExpect(jsonPath("$.summary.lastCompletedAt").doesNotExist())
                .andExpect(jsonPath("$.weekly[*].count", everyItem(is(0))))
                .andExpect(jsonPath("$.recentSessions", hasSize(0)))
                .andExpect(jsonPath("$.exercises", hasSize(0)))
                .andExpect(jsonPath("$.measurementsAccess").value("OWNER"))
                .andExpect(jsonPath("$.measurements.currentWeightKg").doesNotExist())
                .andExpect(jsonPath("$.measurements.weight", hasSize(0)));
    }

    @Test
    void dadosReais_periodos_calculosEDetalheVsLegado() throws Exception {
        // sessão detalhada: 3 séries de 12, 10, 8 → 30 repetições
        api.call(post("/me/workouts/" + workout + "/execution"), student);
        api.recordExercise(student, workout, 1, "[12,10,8]");
        api.call(withKey(post("/me/workouts/" + workout + "/execution/finish"), UUID.randomUUID()), student);
        // conclusão legada (sem detalhe) agora e outra há 60 dias (gravada direto, como um histórico antigo)
        api.call(withKey(post("/me/workouts/" + workout + "/sessions"), UUID.randomUUID()), student);
        jdbc.update("INSERT INTO workout_sessions (workout_id, request_id, completed_at) VALUES (?, ?, now() - interval '60 days')",
                workout, UUID.randomUUID());
        // medidas: uma há 100 dias e uma agora
        api.send(withKey(post("/me/measurements"), UUID.randomUUID()), student,
                json("{'weightKg':70,'measuredAt':'%s'}", java.time.Instant.now().minus(java.time.Duration.ofDays(100))));
        api.send(withKey(post("/me/measurements"), UUID.randomUUID()), student, json("{'weightKg':68.5}"));

        api.call(get("/me/evolution?range=30d&tz=America/Sao_Paulo"), student).andExpect(status().isOk())
                .andExpect(jsonPath("$.summary.completedSessions").value(2))
                .andExpect(jsonPath("$.summary.totalCompletedSessions").value(3))
                .andExpect(jsonPath("$.summary.detailedSessions").value(1))
                .andExpect(jsonPath("$.summary.exercisesPerformed").value(1))
                .andExpect(jsonPath("$.weekly[-1].count").value(2))
                .andExpect(jsonPath("$.recentSessions", hasSize(2)))
                .andExpect(jsonPath("$.recentSessions[?(@.detailed == true)].exercisesDone", contains(1)))
                .andExpect(jsonPath("$.exercises[0].name").value("Agachamento livre"))
                .andExpect(jsonPath("$.exercises[0].points[0].sets").value(3))
                .andExpect(jsonPath("$.exercises[0].points[0].totalReps").value(30))
                .andExpect(jsonPath("$.exercises[0].points[0].reps", contains(12, 10, 8)))
                .andExpect(jsonPath("$.measurements.currentWeightKg").value(68.5))
                .andExpect(jsonPath("$.measurements.weight", hasSize(1))); // a de 100 dias fica fora

        api.call(get("/me/evolution?range=90d"), student)
                .andExpect(jsonPath("$.summary.completedSessions").value(3))
                .andExpect(jsonPath("$.measurements.weight", hasSize(1)));
        api.call(get("/me/evolution?range=all"), student)
                .andExpect(jsonPath("$.summary.completedSessions").value(3))
                .andExpect(jsonPath("$.measurements.weight", hasSize(2)))
                .andExpect(jsonPath("$.monthly[*].count", hasItem(greaterThanOrEqualTo(1))));

        api.call(get("/me/evolution?range=7d"), student).andExpect(status().isBadRequest());
        api.call(get("/me/evolution?tz=Mars/Base"), student).andExpect(status().isBadRequest());
    }

    @Test
    void personal_veSoOVinculoDele_eMedidasSoComPermissao() throws Exception {
        api.send(withKey(post("/me/measurements"), UUID.randomUUID()), student, json("{'weightKg':61}"));
        api.call(withKey(post("/me/workouts/" + workout + "/sessions"), UUID.randomUUID()), student);

        api.call(get("/students/" + created.linkId() + "/evolution?range=all"), personal).andExpect(status().isOk())
                .andExpect(jsonPath("$.summary.totalCompletedSessions").value(1))
                .andExpect(jsonPath("$.measurementsAccess").value("VIEW"))
                .andExpect(jsonPath("$.measurements.currentWeightKg").value(61.0));

        // aluno revoga a visualização: frequência continua (treinos do personal), medidas somem
        api.send(put("/me/links/" + created.linkId() + "/permissions"), student, json("{'canViewMeasurements':false,'canEditMeasurements':false}"));
        api.call(get("/students/" + created.linkId() + "/evolution?range=all"), personal)
                .andExpect(jsonPath("$.measurementsAccess").value("NONE"))
                .andExpect(jsonPath("$.measurements").doesNotExist())
                .andExpect(jsonPath("$.summary.totalCompletedSessions").value(1));

        // outro personal: não existe para ele
        String other = api.newPersonal("Outro");
        api.call(get("/students/" + created.linkId() + "/evolution"), other).andExpect(status().isNotFound());

        // vínculo de outro personal com a mesma aluna não enxerga as conclusões dos treinos do primeiro
        long request = Api.id(api.send(post("/link-requests"), other, json("{'username':'%s'}", created.username())).andReturn());
        api.call(post("/me/link-requests/" + request + "/accept"), student);
        net.minidev.json.JSONArray ids = Api.read(api.call(get("/students"), other).andReturn(), "$[?(@.username == '" + created.username() + "')].id");
        long otherLink = ((Number) ids.get(0)).longValue();
        api.call(get("/students/" + otherLink + "/evolution?range=all"), other)
                .andExpect(jsonPath("$.summary.totalCompletedSessions").value(0))
                .andExpect(jsonPath("$.measurementsAccess").value("NONE"));
        // a própria aluna vê tudo (dos dois vínculos)
        api.call(get("/me/evolution?range=all"), student).andExpect(jsonPath("$.summary.totalCompletedSessions").value(1));
    }
}

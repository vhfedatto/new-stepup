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
import static org.hamcrest.Matchers.hasSize;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

/** v0.1.8 — ficha física, histórico de medidas e permissões por vínculo (titular = aluno). */
@IntegrationTest
class ProfilePermissionsIntegrationTest {

    @Autowired MockMvc mvc;
    @Autowired UserRepository users;
    @Autowired PasswordEncoder encoder;
    @Autowired JdbcTemplate jdbc;

    private Api api;
    private String personal;
    private String other;

    @BeforeEach
    void setUp() throws Exception {
        api = new Api(mvc, users, encoder);
        personal = api.newPersonal("Personal A");
        other = api.newPersonal("Personal B");
    }

    @Test
    void cadastroComFichaInicial_viraPrimeiroRegistroDoHistorico_comAutorPersonal() throws Exception {
        Api.Created ana = api.createStudent(personal, "Ana Beatriz Martins",
                "'goal':'HYPERTROPHY','weightKg':62.5,'heightCm':165.0");
        assertThat(ana.username()).isEqualTo("ana.martins");

        String student = api.login(ana.email());
        api.call(get("/me/profile"), student).andExpect(status().isOk())
                .andExpect(jsonPath("$.username").value("ana.martins"))
                .andExpect(jsonPath("$.goal").value("HYPERTROPHY"))
                .andExpect(jsonPath("$.current.weightKg").value(62.5))
                .andExpect(jsonPath("$.current.heightCm").value(165.0))
                .andExpect(jsonPath("$.updatedByName").value("Personal A"));
        api.call(get("/me/measurements"), student)
                .andExpect(jsonPath("$", hasSize(1)))
                .andExpect(jsonPath("$[0].source").value("PERSONAL"))
                .andExpect(jsonPath("$[0].recordedByName").value("Personal A"));
    }

    @Test
    void fichaSemMedidas_eOpcional_valoresAusentesFicamNulos() throws Exception {
        Api.Created bia = api.createStudent(personal, "Bia Souza", null);
        String student = api.login(bia.email());
        api.call(get("/me/profile"), student).andExpect(status().isOk())
                .andExpect(jsonPath("$.birthDate").doesNotExist())
                .andExpect(jsonPath("$.goal").doesNotExist())
                .andExpect(jsonPath("$.current.weightKg").doesNotExist())
                .andExpect(jsonPath("$.current.heightCm").doesNotExist());
        api.call(get("/me/measurements"), student).andExpect(jsonPath("$", hasSize(0)));

        api.send(put("/me/profile"), student, json("{'birthDate':'1998-04-10','goal':'MOBILITY'}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.goal").value("MOBILITY"))
                .andExpect(jsonPath("$.updatedByName").value("Bia Souza"));
    }

    @Test
    void medidasInvalidas_400_eNadaEGravado() throws Exception {
        Api.Created c = api.createStudent(personal, "Caio Lima", null);
        String student = api.login(c.email());
        api.send(withKey(post("/me/measurements"), UUID.randomUUID()), student, json("{'weightKg':5}")).andExpect(status().isBadRequest());
        api.send(withKey(post("/me/measurements"), UUID.randomUUID()), student, json("{'heightCm':400}")).andExpect(status().isBadRequest());
        api.send(withKey(post("/me/measurements"), UUID.randomUUID()), student, "{}").andExpect(status().isBadRequest());
        api.send(withKey(post("/me/measurements"), UUID.randomUUID()), student, json("{'weightKg':70,'measuredAt':'2999-01-01T00:00:00Z'}"))
                .andExpect(status().isBadRequest());
        api.send(put("/me/profile"), student, json("{'goal':'DIET'}")).andExpect(status().isBadRequest());
        api.call(get("/me/measurements"), student).andExpect(jsonPath("$", hasSize(0)));
    }

    @Test
    void historicoPreservado_atualEhOMaisRecente_eReenvioNaoDuplica() throws Exception {
        Api.Created d = api.createStudent(personal, "Davi Rocha", null);
        String student = api.login(d.email());
        UUID key = UUID.randomUUID();
        api.send(withKey(post("/me/measurements"), UUID.randomUUID()), student,
                json("{'weightKg':80.0,'heightCm':178,'measuredAt':'2026-01-10T10:00:00Z'}")).andExpect(status().isCreated());
        api.send(withKey(post("/me/measurements"), key), student, json("{'weightKg':78.4}")).andExpect(status().isCreated());
        // mesmo envio de novo (duplo clique / retry): devolve a mesma medida, não cria outra
        api.send(withKey(post("/me/measurements"), key), student, json("{'weightKg':78.4}"))
                .andExpect(status().isOk()).andExpect(header().string("Idempotent-Replayed", "true"));

        api.call(get("/me/measurements"), student).andExpect(jsonPath("$", hasSize(2)))
                .andExpect(jsonPath("$[0].weightKg").value(78.4))
                .andExpect(jsonPath("$[1].weightKg").value(80.0));
        // peso atual = registro mais recente com peso; altura atual = o mais recente com altura (independentes)
        api.call(get("/me/profile"), student)
                .andExpect(jsonPath("$.current.weightKg").value(78.4))
                .andExpect(jsonPath("$.current.heightCm").value(178.0));
    }

    @Test
    void personalDoCadastro_vEEdita_ateOAlunoRevogar_eNaoEditaDepois() throws Exception {
        Api.Created e = api.createStudent(personal, "Eva Nunes", null);
        String student = api.login(e.email());
        long link = e.linkId();

        api.send(withKey(post("/students/" + link + "/measurements"), UUID.randomUUID()), personal, json("{'weightKg':60}"))
                .andExpect(status().isCreated());
        api.call(get("/students/" + link + "/profile"), personal)
                .andExpect(jsonPath("$.canViewMeasurements").value(true))
                .andExpect(jsonPath("$.canEditMeasurements").value(true))
                .andExpect(jsonPath("$.profile.current.weightKg").value(60.0));

        long linkIdForStudent = ((Number) Api.read(api.call(get("/me/links"), student).andReturn(), "$[0].id")).longValue();
        assertThat(linkIdForStudent).isEqualTo(link);

        // revoga só a edição
        api.send(put("/me/links/" + link + "/permissions"), student, json("{'canViewMeasurements':true,'canEditMeasurements':false}"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.permissionsUpdatedByName").value("Eva Nunes"));
        api.send(withKey(post("/students/" + link + "/measurements"), UUID.randomUUID()), personal, json("{'weightKg':59}"))
                .andExpect(status().isForbidden());
        api.send(put("/students/" + link + "/profile"), personal, json("{'goal':'STRENGTH'}")).andExpect(status().isForbidden());
        api.call(get("/students/" + link + "/measurements"), personal).andExpect(status().isOk()).andExpect(jsonPath("$", hasSize(1)));

        // revoga a visualização: leitura negada e ficha omitida
        api.send(put("/me/links/" + link + "/permissions"), student, json("{'canViewMeasurements':false,'canEditMeasurements':false}"))
                .andExpect(status().isOk());
        api.call(get("/students/" + link + "/measurements"), personal).andExpect(status().isForbidden());
        api.call(get("/students/" + link + "/profile"), personal)
                .andExpect(jsonPath("$.canViewMeasurements").value(false))
                .andExpect(jsonPath("$.profile").doesNotExist());
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM body_measurements bm JOIN students s ON s.user_id = bm.user_id WHERE s.id = ?",
                Long.class, link)).isEqualTo(1);
    }

    @Test
    void editarImplicaVisualizar_eOutroPersonalNaoAcessa_nemPorId() throws Exception {
        Api.Created f = api.createStudent(personal, "Fabio Dias", null);
        String student = api.login(f.email());
        api.send(put("/me/links/" + f.linkId() + "/permissions"), student, json("{'canViewMeasurements':false,'canEditMeasurements':true}"))
                .andExpect(jsonPath("$.canViewMeasurements").value(true))
                .andExpect(jsonPath("$.canEditMeasurements").value(true));

        api.call(get("/students/" + f.linkId() + "/profile"), other).andExpect(status().isNotFound());
        api.call(get("/students/" + f.linkId() + "/measurements"), other).andExpect(status().isNotFound());
        api.send(withKey(post("/students/" + f.linkId() + "/measurements"), UUID.randomUUID()), other, json("{'weightKg':70}"))
                .andExpect(status().isNotFound());
        // aluno não muda permissões de vínculo alheio; personal não usa as rotas do aluno
        Api.Created g = api.createStudent(other, "Gil Prado", null);
        api.send(put("/me/links/" + g.linkId() + "/permissions"), student, json("{'canViewMeasurements':true,'canEditMeasurements':true}"))
                .andExpect(status().isNotFound());
        api.send(put("/me/links/" + f.linkId() + "/permissions"), personal, json("{'canViewMeasurements':true,'canEditMeasurements':true}"))
                .andExpect(status().isForbidden());
    }
}

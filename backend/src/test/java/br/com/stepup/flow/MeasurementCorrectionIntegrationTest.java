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
import org.springframework.test.web.servlet.MvcResult;

import java.time.Duration;
import java.time.Instant;
import java.util.UUID;

import static br.com.stepup.support.Api.json;
import static br.com.stepup.support.Api.withKey;
import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.hasSize;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

/**
 * v1.1.1 — registrar ≠ corrigir. Correção mantém o id e a data, troca o valor e grava a auditoria; nada de
 * ponto falso de evolução. Mesmo dia pede confirmação; duas observações legítimas continuam possíveis.
 */
@IntegrationTest
class MeasurementCorrectionIntegrationTest {

    @Autowired MockMvc mvc;
    @Autowired UserRepository users;
    @Autowired PasswordEncoder encoder;
    @Autowired JdbcTemplate jdbc;

    private Api api;
    private String personal;

    @BeforeEach
    void setUp() throws Exception {
        api = new Api(mvc, users, encoder);
        personal = api.newPersonal("Personal Correção");
    }

    private long add(String token, String path, String body) throws Exception {
        return Api.id(api.send(withKey(post(path), UUID.randomUUID()), token, body).andExpect(status().isCreated()).andReturn());
    }

    @Test
    void alturaDigitadaErrada_corrigidaNoMesmoDia_naoViraEvolucao_eAuditoriaGuardaOValorAnterior() throws Exception {
        Api.Created ana = api.createStudent(personal, "Ana Correcao", null);
        String student = api.login(ana.email());
        long id = add(student, "/me/measurements", json("{'heightCm':172}"));

        // 09:05 — registrar de novo no mesmo dia: a API detecta e devolve a observação existente
        api.send(withKey(post("/me/measurements"), UUID.randomUUID()), student, json("{'heightCm':174}"))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("SAME_DAY_MEASUREMENT"))
                .andExpect(jsonPath("$.existing", hasSize(1)))
                .andExpect(jsonPath("$.existing[0].id").value(id))
                .andExpect(jsonPath("$.existing[0].heightCm").value(172.0));

        // o aluno escolhe CORRIGIR a existente
        MvcResult corrected = api.send(put("/me/measurements/" + id), student, json("{'heightCm':174}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.id").value(id))
                .andExpect(jsonPath("$.heightCm").value(174.0))
                .andExpect(jsonPath("$.revisionCount").value(1))
                .andExpect(jsonPath("$.revisedByName").value("Ana Correcao"))
                .andExpect(jsonPath("$.revisions", hasSize(1)))
                .andExpect(jsonPath("$.revisions[0].action").value("CORRECTED"))
                .andExpect(jsonPath("$.revisions[0].previousHeightCm").value(172.0))
                .andExpect(jsonPath("$.revisions[0].newHeightCm").value(174.0))
                .andExpect(jsonPath("$.revisions[0].source").value("STUDENT"))
                .andReturn();
        assertThat((String) Api.read(corrected, "$.revisedAt")).isNotBlank();

        // uma única observação, com o valor válido; altura atual = 174
        api.call(get("/me/measurements"), student).andExpect(jsonPath("$", hasSize(1)))
                .andExpect(jsonPath("$[0].heightCm").value(174.0));
        api.call(get("/me/profile"), student).andExpect(jsonPath("$.current.heightCm").value(174.0));
        api.call(get("/me/evolution?range=all"), student).andExpect(jsonPath("$.measurements.currentHeightCm").value(174.0));
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM body_measurements WHERE user_id = (SELECT id FROM users WHERE email = ?)",
                Long.class, ana.email())).isEqualTo(1);
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM body_measurement_revisions WHERE measurement_id = ?", Long.class, id)).isEqualTo(1);
    }

    @Test
    void pesoCorrigido_graficoUsaOValorCorrigido_semPontoExtra_eDataDaObservacaoNaoMuda() throws Exception {
        Api.Created bia = api.createStudent(personal, "Bia Correcao", null);
        String student = api.login(bia.email());
        Instant lastWeek = Instant.now().minus(Duration.ofDays(7));
        add(student, "/me/measurements", json("{'weightKg':70,'measuredAt':'%s'}", lastWeek));
        long today = add(student, "/me/measurements", json("{'weightKg':96}"));
        String measuredAt = Api.read(api.call(get("/me/measurements"), student).andReturn(), "$[0].measuredAt");

        api.send(put("/me/measurements/" + today), student, json("{'weightKg':69.6}")).andExpect(status().isOk())
                .andExpect(jsonPath("$.measuredAt").value(measuredAt));

        api.call(get("/me/evolution?range=30d"), student)
                .andExpect(jsonPath("$.measurements.weight", hasSize(2)))
                .andExpect(jsonPath("$.measurements.weight[1].weightKg").value(69.6))
                .andExpect(jsonPath("$.measurements.currentWeightKg").value(69.6));
    }

    @Test
    void duasPesagensLegitimasNoMesmoDia_soComConfirmacao_eReenvioIdempotenteNaoCaiNoAvisoDeMesmoDia() throws Exception {
        Api.Created caio = api.createStudent(personal, "Caio Correcao", null);
        String student = api.login(caio.email());
        UUID key = UUID.randomUUID();
        api.send(withKey(post("/me/measurements"), key), student, json("{'weightKg':80.2}")).andExpect(status().isCreated());
        // retry da MESMA intenção: devolve a original (não é "mesmo dia")
        api.send(withKey(post("/me/measurements"), key), student, json("{'weightKg':80.2}"))
                .andExpect(status().isOk()).andExpect(header().string("Idempotent-Replayed", "true"));

        // segunda pesagem, intencional
        api.send(withKey(post("/me/measurements"), UUID.randomUUID()), student, json("{'weightKg':79.4,'allowSameDay':true}"))
                .andExpect(status().isCreated());
        api.call(get("/me/measurements"), student).andExpect(jsonPath("$", hasSize(2)));

        // tipo diferente no mesmo dia não conflita (só peso registrado até aqui)
        api.send(withKey(post("/me/measurements"), UUID.randomUUID()), student, json("{'heightCm':181}")).andExpect(status().isCreated());
        // dia anterior também não conflita
        api.send(withKey(post("/me/measurements"), UUID.randomUUID()), student,
                json("{'weightKg':81,'measuredAt':'%s'}", Instant.now().minus(Duration.ofDays(2)))).andExpect(status().isCreated());
    }

    @Test
    void mesmoDiaRespeitaOFusoInformado() throws Exception {
        Api.Created d = api.createStudent(personal, "Davi Fuso", null);
        String student = api.login(d.email());
        // 23:30 de 10/03 em São Paulo = 02:30Z de 11/03
        add(student, "/me/measurements", json("{'weightKg':75,'measuredAt':'2026-03-11T02:30:00Z'}"));
        // 10:00 de 11/03 em São Paulo: outro dia local → sem conflito
        api.send(withKey(post("/me/measurements"), UUID.randomUUID()), student,
                json("{'weightKg':75.4,'measuredAt':'2026-03-11T13:00:00Z','timeZone':'America/Sao_Paulo'}")).andExpect(status().isCreated());
        // em UTC os dois primeiros caem no mesmo dia → conflito
        api.send(withKey(post("/me/measurements"), UUID.randomUUID()), student,
                json("{'weightKg':75.1,'measuredAt':'2026-03-11T20:00:00Z','timeZone':'UTC'}")).andExpect(status().isConflict());
        api.send(withKey(post("/me/measurements"), UUID.randomUUID()), student,
                json("{'weightKg':75.1,'timeZone':'Lua/Base'}")).andExpect(status().isBadRequest());
    }

    @Test
    void descartarRegistroAntigoDuplicado_saiDoAtualEDoGrafico_masFicaNoHistoricoComAuditoria() throws Exception {
        Api.Created e = api.createStudent(personal, "Eva Duplicada", null);
        String student = api.login(e.email());
        // registros preexistentes do tipo 172 → 174 no mesmo dia (antes desta versão)
        long wrong = add(student, "/me/measurements", json("{'heightCm':172}"));
        long right = add(student, "/me/measurements", json("{'heightCm':174,'allowSameDay':true}"));

        api.call(post("/me/measurements/" + wrong + "/discard"), student).andExpect(status().isOk())
                .andExpect(jsonPath("$.discarded").value(true))
                .andExpect(jsonPath("$.discardedByName").value("Eva Duplicada"))
                .andExpect(jsonPath("$.revisions[0].action").value("DISCARDED"))
                .andExpect(jsonPath("$.revisions[0].previousHeightCm").value(172.0));
        // idempotente: descartar de novo não cria outra auditoria
        api.call(post("/me/measurements/" + wrong + "/discard"), student).andExpect(status().isOk());
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM body_measurement_revisions WHERE measurement_id = ?", Long.class, wrong)).isEqualTo(1);

        api.call(get("/me/measurements"), student).andExpect(jsonPath("$", hasSize(2)));
        api.call(get("/me/profile"), student).andExpect(jsonPath("$.current.heightCm").value(174.0));
        // descartada não conta como "mesmo dia" nem pode ser corrigida
        api.send(put("/me/measurements/" + wrong), student, json("{'heightCm':173}")).andExpect(status().isConflict());
        api.send(put("/me/measurements/" + right), student, json("{'heightCm':174}")).andExpect(status().isOk())
                .andExpect(jsonPath("$.revisionCount").value(0)); // mesmo valor: nenhuma auditoria
    }

    @Test
    void personalComEdicao_corrige_eRevogacaoBloqueiaNovasCorrecoes_eOutroAlunoNaoEAlcancado() throws Exception {
        Api.Created f = api.createStudent(personal, "Fabio Corrigido", null);
        String student = api.login(f.email());
        long link = f.linkId();
        long id = add(personal, "/students/" + link + "/measurements", json("{'weightKg':90}"));

        api.send(put("/students/" + link + "/measurements/" + id), personal, json("{'weightKg':80}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.revisions[0].source").value("PERSONAL"))
                .andExpect(jsonPath("$.revisedByName").value("Personal Correção"));
        // o titular vê quem corrigiu
        api.call(get("/me/measurements"), student).andExpect(jsonPath("$[0].revisions[0].revisedByName").value("Personal Correção"));

        // aluno revoga a edição: correção e descarte do personal passam a 403
        api.send(put("/me/links/" + link + "/permissions"), student, json("{'canViewMeasurements':true,'canEditMeasurements':false}"))
                .andExpect(status().isOk());
        api.send(put("/students/" + link + "/measurements/" + id), personal, json("{'weightKg':81}")).andExpect(status().isForbidden());
        api.call(post("/students/" + link + "/measurements/" + id + "/discard"), personal).andExpect(status().isForbidden());

        // medida de outro aluno não é alcançável pelo vínculo nem pela rota do aluno
        Api.Created g = api.createStudent(personal, "Gil Alheio", null);
        String other = api.login(g.email());
        long foreign = add(other, "/me/measurements", json("{'weightKg':66}"));
        api.send(put("/students/" + link + "/measurements/" + foreign), personal, json("{'weightKg':60}")).andExpect(status().isForbidden());
        api.send(put("/me/measurements/" + foreign), student, json("{'weightKg':60}")).andExpect(status().isNotFound());
        api.call(post("/me/measurements/" + foreign + "/discard"), student).andExpect(status().isNotFound());
        api.send(put("/students/" + g.linkId() + "/measurements/" + id), personal, json("{'weightKg':60}")).andExpect(status().isNotFound());
        api.call(get("/me/measurements"), other).andExpect(jsonPath("$[0].weightKg").value(66.0));

        // personal não usa as rotas do aluno
        api.send(put("/me/measurements/" + id), personal, json("{'weightKg':70}")).andExpect(status().isForbidden());
    }

    @Test
    void correcaoValidaOsValores_eExigeAlgumValor() throws Exception {
        Api.Created h = api.createStudent(personal, "Hugo Valida", null);
        String student = api.login(h.email());
        long id = add(student, "/me/measurements", json("{'weightKg':70}"));
        api.send(put("/me/measurements/" + id), student, "{}").andExpect(status().isBadRequest());
        api.send(put("/me/measurements/" + id), student, json("{'weightKg':5}")).andExpect(status().isBadRequest());
        api.send(put("/me/measurements/" + id), student, json("{'heightCm':900}")).andExpect(status().isBadRequest());
        api.send(put("/me/measurements/999999"), student, json("{'weightKg':70}")).andExpect(status().isNotFound());
        api.call(get("/me/measurements"), student).andExpect(jsonPath("$[0].weightKg").value(70.0))
                .andExpect(jsonPath("$[0].revisionCount").value(0));
    }
}

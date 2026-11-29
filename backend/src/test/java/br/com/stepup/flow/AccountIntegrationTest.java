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
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

/** v1.1.1 — "Meu perfil" (GET/PUT /account) para personal e aluno: só a própria conta, com as regras do @username. */
@IntegrationTest
class AccountIntegrationTest {

    @Autowired MockMvc mvc;
    @Autowired UserRepository users;
    @Autowired PasswordEncoder encoder;

    private Api api;
    private String personal;

    @BeforeEach
    void setUp() throws Exception {
        api = new Api(mvc, users, encoder);
        personal = api.newPersonal("Paula Treinadora");
    }

    @Test
    void personalConsultaOProprioPerfil_comResumoReal() throws Exception {
        api.call(get("/account"), personal).andExpect(status().isOk())
                .andExpect(jsonPath("$.name").value("Paula Treinadora"))
                .andExpect(jsonPath("$.role").value("PERSONAL"))
                .andExpect(jsonPath("$.email").exists())
                .andExpect(jsonPath("$.createdAt").exists())
                .andExpect(jsonPath("$.passwordHash").doesNotExist())
                .andExpect(jsonPath("$.summary.activeStudents").value(0))
                .andExpect(jsonPath("$.summary.activeWorkouts").value(0));

        Api.Created a = api.createStudent(personal, "Aluno Resumo", null);
        long exercise = api.createExercise(personal, "Agachamento resumo");
        api.createWorkout(personal, a.linkId(), "Treino resumo", new long[][]{{exercise, 3, 10}});
        api.call(get("/account"), personal)
                .andExpect(jsonPath("$.summary.activeStudents").value(1))
                .andExpect(jsonPath("$.summary.activeWorkouts").value(1));

        // aluno removido sai das contagens (mesma regra das listas)
        api.call(delete("/students/" + a.linkId()), personal).andExpect(status().isNoContent());
        api.call(get("/account"), personal)
                .andExpect(jsonPath("$.summary.activeStudents").value(0))
                .andExpect(jsonPath("$.summary.activeWorkouts").value(0));
    }

    @Test
    void alunoConsultaEEditaOProprioPerfil_semResumoDePersonal() throws Exception {
        Api.Created ana = api.createStudent(personal, "Ana Perfil", null);
        String student = api.login(ana.email());
        api.call(get("/account"), student).andExpect(status().isOk())
                .andExpect(jsonPath("$.role").value("STUDENT"))
                .andExpect(jsonPath("$.email").value(ana.email()))
                .andExpect(jsonPath("$.username").value(ana.username()))
                .andExpect(jsonPath("$.summary").doesNotExist());

        api.send(put("/account"), student, json("{'name':'  Ana Beatriz Perfil ','username':'@Ana.Perfil.Nova'}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.name").value("Ana Beatriz Perfil"))
                .andExpect(jsonPath("$.username").value("ana.perfil.nova"))
                .andExpect(jsonPath("$.email").value(ana.email()));
        // o personal vê o nome novo (mesma conta, sem segundo sistema de cadastro)
        api.call(get("/students/" + ana.linkId()), personal).andExpect(jsonPath("$.name").value("Ana Beatriz Perfil"));
        api.call(get("/me/profile"), student).andExpect(jsonPath("$.username").value("ana.perfil.nova"));
    }

    @Test
    void edicaoRespeitaAsRegrasDoUsername_eNaoMexeEmEmailNemPapel() throws Exception {
        Api.Created a = api.createStudent(personal, "Bruno Regras", null);
        Api.Created b = api.createStudent(personal, "Carla Ocupada", null);
        String student = api.login(a.email());

        api.send(put("/account"), student, json("{'name':'Bruno','username':'%s'}", b.username())).andExpect(status().isConflict());
        api.send(put("/account"), student, json("{'name':'Bruno','username':'admin'}")).andExpect(status().isBadRequest());
        api.send(put("/account"), student, json("{'name':'Bruno','username':'stepup.bruno'}")).andExpect(status().isBadRequest());
        api.send(put("/account"), student, json("{'name':'Bruno','username':'a b'}")).andExpect(status().isBadRequest());
        api.send(put("/account"), student, json("{'name':'','username':'%s'}", a.username())).andExpect(status().isBadRequest());
        // campos que não pertencem ao contrato são ignorados: e-mail e papel não mudam
        api.send(put("/account"), student, json("{'name':'Bruno','username':'%s','email':'novo@test.dev','role':'PERSONAL'}", a.username()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.email").value(a.email()))
                .andExpect(jsonPath("$.role").value("STUDENT"));
        // login continua com o e-mail original
        api.login(a.email());
    }

    @Test
    void semToken_401_eNaoHaRotaParaContaDeOutroUsuario() throws Exception {
        mvc.perform(get("/account")).andExpect(status().isUnauthorized());
        mvc.perform(put("/account").contentType("application/json").content(json("{'name':'X','username':'xxxx'}")))
                .andExpect(status().isUnauthorized());
        // não existe /account/{id}
        api.call(get("/account/1"), personal).andExpect(status().isNotFound());
    }
}

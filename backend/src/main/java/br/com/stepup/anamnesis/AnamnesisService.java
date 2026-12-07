package br.com.stepup.anamnesis;

import br.com.stepup.anamnesis.AnamnesisAnswers.Activity;
import br.com.stepup.anamnesis.AnamnesisAnswers.Goals;
import br.com.stepup.anamnesis.AnamnesisAnswers.Nutrition;
import br.com.stepup.anamnesis.AnamnesisDtos.*;
import br.com.stepup.common.exception.CodedConflictException;
import br.com.stepup.common.exception.FieldValidationException;
import br.com.stepup.common.exception.NotFoundException;
import br.com.stepup.user.User;
import br.com.stepup.user.UserRepository;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.time.Instant;
import java.util.*;
import java.util.stream.Collectors;

/**
 * Anamnese do aluno (v0.1.1).
 *
 * Titular (aluno): inicia, salva rascunho (no servidor, para retomar em outro aparelho), conclui, atualiza,
 * consulta o histórico e pode pedir a exclusão. Toda escrita trava a linha e confere o expectedVersion:
 * dois aparelhos não se sobrescrevem em silêncio (409 ANAMNESIS_VERSION_CONFLICT).
 *
 * Histórico: concluir grava uma revisão NOVA e imutável; a anterior continua consultável. Reenviar as
 * mesmas respostas não cria revisão (duplo clique, retry).
 *
 * Profissionais: {@link #shared} devolve só a revisão vigente, filtrada pelos escopos que o aluno concedeu
 * AO VÍNCULO — quem chama (service do vínculo) já validou o vínculo ativo e o papel. Nunca o rascunho.
 *
 * Nada aqui é registrado em log: respostas são dados pessoais sensíveis (LGPD — necessidade e segurança).
 */
@Service
@Transactional
public class AnamnesisService {

    static final String VERSION_CONFLICT = "ANAMNESIS_VERSION_CONFLICT";

    private final AnamnesisRepository anamneses;
    private final AnamnesisRevisionRepository revisions;
    private final AnamnesisErasureRepository erasures;
    private final AnamnesisJson json;
    private final UserRepository users;

    public AnamnesisService(AnamnesisRepository anamneses, AnamnesisRevisionRepository revisions,
                            AnamnesisErasureRepository erasures, AnamnesisJson json, UserRepository users) {
        this.anamneses = anamneses;
        this.revisions = revisions;
        this.erasures = erasures;
        this.json = json;
        this.users = users;
    }

    // ---------------------------------------------------------------- titular

    @Transactional(readOnly = true)
    public State state(Long userId) {
        return anamneses.findByUserId(userId).map(this::state).orElseGet(State::notStarted);
    }

    /** created = false quando já existia (iniciar é idempotente). */
    public record Started(State state, boolean created) {
    }

    public Started start(Long userId) {
        boolean created = anamneses.insertIfAbsent(userId, AnamnesisAnswers.SCHEMA_VERSION) == 1;
        Anamnesis a = anamneses.findByUserId(userId).orElseThrow(() -> new IllegalStateException("Anamnese não encontrada após o INSERT"));
        return new Started(state(a), created);
    }

    public State saveDraft(Long userId, DraftRequest req) {
        AnamnesisStep step = step(req.step());
        Anamnesis a = locked(userId);
        AnamnesisAnswers answers = req.answers().normalized();
        // Mesmo conteúdo e mesma etapa (autosave repetido): nada muda, a versão fica igual.
        if (a.hasDraft() && Objects.equals(read(a.getDraft(), a.getSchemaVersion()), answers)
                && Objects.equals(a.getDraftStep(), step == null ? null : step.code())) {
            return state(a);
        }
        requireVersion(a, req.expectedVersion());
        a.saveDraft(json.write(answers), step, userId, Instant.now());
        anamneses.saveAndFlush(a);
        return state(a);
    }

    /** Descarta edições não concluídas (a revisão vigente continua como está). */
    public State discardDraft(Long userId, long expectedVersion) {
        Anamnesis a = locked(userId);
        if (!a.hasDraft()) return state(a);
        requireVersion(a, expectedVersion);
        a.clearDraft(Instant.now());
        anamneses.saveAndFlush(a);
        return state(a);
    }

    public State submit(Long userId, SubmitRequest req) {
        Anamnesis a = locked(userId);
        AnamnesisAnswers answers = req.answers().normalized();
        Optional<AnamnesisRevision> current = current(a);
        // Reenvio das respostas já vigentes (duplo clique/retry depois do sucesso): devolve o estado, sem nova revisão.
        if (current.isPresent() && !a.hasDraft() && Objects.equals(read(current.get()), answers)) return state(a);
        requireVersion(a, req.expectedVersion());
        Map<String, String> missing = answers.missingForCompletion();
        if (!missing.isEmpty()) throw new FieldValidationException(missing);

        Instant now = Instant.now();
        if (current.isPresent() && Objects.equals(read(current.get()), answers)) {
            // Rascunho aberto mas sem mudança real: só descarta o rascunho.
            a.clearDraft(now);
        } else {
            AnamnesisRevision revision = revisions.saveAndFlush(
                    new AnamnesisRevision(a.getId(), a.getRevisionCount() + 1, json.write(answers), userId, now));
            a.completed(revision, now);
        }
        anamneses.saveAndFlush(a);
        return state(a);
    }

    @Transactional(readOnly = true)
    public List<RevisionSummary> revisions(Long userId) {
        Optional<Anamnesis> a = anamneses.findByUserId(userId);
        if (a.isEmpty()) return List.of();
        List<AnamnesisRevision> list = revisions.findAllByAnamnesisIdOrderByRevisionNumberAsc(a.get().getId());
        Map<Long, String> names = namesOf(list);
        List<RevisionSummary> out = new ArrayList<>();
        AnamnesisAnswers previous = null;
        for (AnamnesisRevision r : list) {
            AnamnesisAnswers answers = read(r);
            out.add(new RevisionSummary(r.getRevisionNumber(), r.getSubmittedAt(), names.get(r.getSubmittedBy()), answers.changedSince(previous)));
            previous = answers;
        }
        Collections.reverse(out); // mais recente primeiro
        return out;
    }

    @Transactional(readOnly = true)
    public RevisionDetail revision(Long userId, int number) {
        Anamnesis a = anamneses.findByUserId(userId).orElseThrow(() -> new NotFoundException("Revisão", number));
        AnamnesisRevision r = revisions.findByAnamnesisIdAndRevisionNumber(a.getId(), number)
                .orElseThrow(() -> new NotFoundException("Revisão", number));
        AnamnesisAnswers previous = number <= 1 ? null
                : revisions.findByAnamnesisIdAndRevisionNumber(a.getId(), number - 1).map(this::read).orElse(null);
        AnamnesisAnswers answers = read(r);
        return new RevisionDetail(r.getRevisionNumber(), r.getSubmittedAt(), namesOf(List.of(r)).get(r.getSubmittedBy()),
                r.getSchemaVersion(), answers.changedSince(previous), answers);
    }

    /**
     * Exclusão a pedido do titular (LGPD): apaga rascunho e TODAS as revisões. Fica só o registro de que o
     * pedido foi atendido (data e quantidade), sem conteúdo. Idempotente. Ficha física e treinos não são tocados.
     */
    public void erase(Long userId) {
        Optional<Anamnesis> locked = anamneses.lockOfUser(userId);
        if (locked.isEmpty()) return;
        Anamnesis a = locked.get();
        int count = a.getRevisionCount();
        Long id = a.getId();
        revisions.deleteAllOfAnamnesis(id);
        anamneses.deleteNow(id);
        erasures.save(new AnamnesisErasure(userId, Instant.now(), count));
    }

    // ---------------------------------------------------------------- profissional (vínculo já validado por quem chama)

    @Transactional(readOnly = true)
    public SharedAnamnesis shared(Long subjectUserId, AnamnesisScopes scopes) {
        if (!scopes.any()) return SharedAnamnesis.nothing(scopes);
        Optional<Anamnesis> found = anamneses.findByUserId(subjectUserId);
        if (found.isEmpty()) {
            return new SharedAnamnesis(scopes, AnamnesisStatus.NOT_STARTED, null, null, null, null, null, null, null, null);
        }
        Anamnesis a = found.get();
        Optional<AnamnesisRevision> current = current(a);
        if (current.isEmpty()) {
            return new SharedAnamnesis(scopes, a.getStatus(), null, null, null, null, null, null, null, null);
        }
        return filtered(a, current.get(), scopes);
    }

    /**
     * v0.1.2 — histórico de versões para um profissional autorizado (permissão específica "histórico da anamnese"):
     * cada revisão filtrada pelos MESMOS escopos da versão vigente. Mais recente primeiro. Nunca o rascunho.
     */
    @Transactional(readOnly = true)
    public List<SharedAnamnesis> sharedRevisions(Long subjectUserId, AnamnesisScopes scopes) {
        if (!scopes.any()) return List.of();
        Optional<Anamnesis> found = anamneses.findByUserId(subjectUserId);
        if (found.isEmpty()) return List.of();
        List<SharedAnamnesis> out = new ArrayList<>();
        for (AnamnesisRevision r : revisions.findAllByAnamnesisIdOrderByRevisionNumberAsc(found.get().getId())) {
            out.add(filtered(found.get(), r, scopes));
        }
        Collections.reverse(out);
        return out;
    }

    private SharedAnamnesis filtered(Anamnesis a, AnamnesisRevision r, AnamnesisScopes scopes) {
        AnamnesisAnswers x = read(r);
        Goals g = x.goals();
        SharedGoals goals = g == null ? null : nullIfAllNull(new SharedGoals(
                scopes.activity() ? g.trainingGoals() : null,
                scopes.nutrition() ? g.nutritionGoals() : null,
                g.challenges(), g.expectations(), g.notes()));
        Activity activity = scopes.activity() ? x.activity() : null;
        Nutrition nutrition = scopes.nutrition() ? x.nutrition() : null;
        return new SharedAnamnesis(scopes, a.getStatus(), r.getRevisionNumber(), r.getSubmittedAt(), a.getFirstCompletedAt(),
                x.general(), activity, scopes.health() ? x.health() : null, nutrition, goals);
    }

    /** Status de vários titulares (listas do profissional). Quem chama decide para quais mostrar. */
    @Transactional(readOnly = true)
    public Map<Long, AnamnesisStatus> statusOf(Collection<Long> userIds) {
        if (userIds.isEmpty()) return Map.of();
        Map<Long, AnamnesisStatus> map = anamneses.findAllByUserIdIn(userIds).stream()
                .collect(Collectors.toMap(Anamnesis::getUserId, Anamnesis::getStatus));
        Map<Long, AnamnesisStatus> out = new HashMap<>();
        userIds.forEach(id -> out.put(id, map.getOrDefault(id, AnamnesisStatus.NOT_STARTED)));
        return out;
    }

    // ---------------------------------------------------------------- helpers

    private Anamnesis locked(Long userId) {
        return anamneses.lockOfUser(userId)
                .orElseThrow(() -> new NotFoundException("Anamnese ainda não iniciada."));
    }

    private static void requireVersion(Anamnesis a, long expected) {
        if (a.getVersion() != expected) {
            throw new CodedConflictException(VERSION_CONFLICT,
                    "Suas respostas foram alteradas em outro aparelho ou aba. Recarregue para continuar de onde parou.");
        }
    }

    private static AnamnesisStep step(String code) {
        if (code == null || code.isBlank()) return null;
        AnamnesisStep step = AnamnesisStep.fromCode(code);
        if (step == null) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Etapa inválida");
        return step;
    }

    private Optional<AnamnesisRevision> current(Anamnesis a) {
        return a.getCurrentRevisionId() == null ? Optional.empty() : revisions.findById(a.getCurrentRevisionId());
    }

    private AnamnesisAnswers read(AnamnesisRevision r) {
        return json.read(r.getAnswers(), r.getSchemaVersion());
    }

    private AnamnesisAnswers read(String draft, int schemaVersion) {
        return json.read(draft, schemaVersion);
    }

    private State state(Anamnesis a) {
        Draft draft = a.hasDraft() ? new Draft(a.getDraftStep(), a.getDraftUpdatedAt(), read(a.getDraft(), a.getSchemaVersion())) : null;
        Current current = current(a)
                .map(r -> new Current(r.getRevisionNumber(), r.getSubmittedAt(), namesOf(List.of(r)).get(r.getSubmittedBy()), read(r)))
                .orElse(null);
        return new State(a.getStatus(), a.getVersion(), AnamnesisAnswers.SCHEMA_VERSION, draft, current, a.getRevisionCount(),
                a.getFirstCompletedAt(), a.getCreatedAt(), a.getUpdatedAt());
    }

    private Map<Long, String> namesOf(List<AnamnesisRevision> list) {
        Set<Long> ids = list.stream().map(AnamnesisRevision::getSubmittedBy).collect(Collectors.toSet());
        return users.findAllById(ids).stream().collect(Collectors.toMap(User::getId, User::getName, (x, y) -> x));
    }

    private static SharedGoals nullIfAllNull(SharedGoals g) {
        return g.trainingGoals() == null && g.nutritionGoals() == null && g.challenges() == null
                && g.expectations() == null && g.notes() == null ? null : g;
    }
}

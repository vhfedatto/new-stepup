package br.com.stepup.link;

import br.com.stepup.audit.AuditAction;
import br.com.stepup.audit.TrainingAudit;
import br.com.stepup.common.exception.ConflictException;
import br.com.stepup.common.exception.NotFoundException;
import br.com.stepup.link.LinkDtos.*;
import br.com.stepup.student.Student;
import br.com.stepup.student.StudentRepository;
import br.com.stepup.user.Role;
import br.com.stepup.user.User;
import br.com.stepup.user.UserRepository;
import br.com.stepup.user.Usernames;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.function.Function;
import java.util.stream.Collectors;

/**
 * Vinculação personal ↔ conta de aluno EXISTENTE por @username (sem criar segunda conta).
 *
 * Regras:
 *  - Busca só encontra contas de ALUNO ativas; resposta de "não encontrado" é a mesma para qualquer caso
 *    (inexistente, personal, desativado) — não revela quais usernames existem nem o e-mail.
 *  - Uma solicitação pendente por par (índice parcial no banco); já vinculado → 409.
 *  - Aceitar cria (ou reativa) o vínculo com origin = LINKED e SEM permissão sobre a ficha física.
 *  - Permissões são do aluno: só ele concede/revoga, por vínculo.
 *  - v0.1.1: só solicitações de TREINO (kind = TRAINING). As de nutrição seguem o mesmo ciclo em
 *    {@link br.com.stepup.nutrition.NutritionLinkService}, que reutiliza a mesma tabela e as mesmas regras.
 */
@Service
@Transactional
public class LinkService {

    private static final Duration RECENT = Duration.ofDays(30);

    private final LinkRequestRepository requests;
    private final StudentRepository links;
    private final UserRepository users;
    private final TrainingAudit audit;

    public LinkService(LinkRequestRepository requests, StudentRepository links, UserRepository users, TrainingAudit audit) {
        this.requests = requests;
        this.links = links;
        this.users = users;
        this.audit = audit;
    }

    // ---------------------------------------------------------------- personal

    public SentRequest request(Long personalId, String rawUsername) {
        String username = Usernames.normalize(rawUsername);
        User student = users.findByUsernameAndRoleAndActiveTrue(username, Role.STUDENT)
                .orElseThrow(() -> new NotFoundException("Nenhum aluno encontrado com o @username informado."));
        if (links.existsByUserIdAndPersonalIdAndActiveTrue(student.getId(), personalId)) {
            throw new ConflictException("Este aluno já está vinculado a você.");
        }
        if (requests.existsByKindAndPersonalIdAndStudentUserIdAndStatus(LinkKind.TRAINING, personalId, student.getId(), LinkRequestStatus.PENDING)) {
            throw new ConflictException("Já existe uma solicitação pendente para este aluno.");
        }
        LinkRequest saved = requests.saveAndFlush(new LinkRequest(personalId, student.getId()));
        return sent(saved, student);
    }

    @Transactional(readOnly = true)
    public List<SentRequest> sent(Long personalId) {
        List<LinkRequest> list = requests.findRecentSent(LinkKind.TRAINING, personalId, Instant.now().minus(RECENT));
        Map<Long, User> byId = usersById(list.stream().map(LinkRequest::getStudentUserId).collect(Collectors.toSet()));
        return list.stream().map(r -> sent(r, byId.get(r.getStudentUserId()))).toList();
    }

    public SentRequest cancel(Long personalId, Long requestId) {
        LinkRequest request = requests.lockForProfessional(LinkKind.TRAINING, requestId, personalId)
                .orElseThrow(() -> new NotFoundException("Solicitação", requestId));
        if (!request.isPending()) throw new ConflictException("Esta solicitação já foi respondida.");
        request.resolve(LinkRequestStatus.CANCELLED);
        return sent(request, users.findById(request.getStudentUserId()).orElse(null));
    }

    // ---------------------------------------------------------------- aluno

    @Transactional(readOnly = true)
    public List<ReceivedRequest> received(Long userId) {
        List<LinkRequest> list = requests.findAllByKindAndStudentUserIdAndStatusOrderByCreatedAtDesc(LinkKind.TRAINING, userId, LinkRequestStatus.PENDING);
        Map<Long, User> byId = usersById(list.stream().map(LinkRequest::getPersonalId).collect(Collectors.toSet()));
        return list.stream()
                .filter(r -> byId.containsKey(r.getPersonalId()) && byId.get(r.getPersonalId()).isActive())
                .map(r -> new ReceivedRequest(r.getId(), party(byId.get(r.getPersonalId())), r.getCreatedAt()))
                .toList();
    }

    public LinkView accept(Long userId, Long requestId) {
        LinkRequest request = pendingForStudent(userId, requestId);
        User personal = users.findById(request.getPersonalId()).filter(User::isActive).filter(u -> u.getRole() == Role.PERSONAL)
                .orElseThrow(() -> new ConflictException("Este personal não está mais disponível."));
        User student = users.findById(userId).orElseThrow(() -> new NotFoundException("Aluno", userId));
        request.resolve(LinkRequestStatus.ACCEPTED);
        Student link = links.findByUserIdAndPersonalId(userId, personal.getId())
                .map(existing -> {
                    if (!existing.isActive()) existing.relink();
                    return existing;
                })
                .orElseGet(() -> links.save(Student.linked(student, personal.getId())));
        links.flush();
        return view(link, personal);
    }

    public void decline(Long userId, Long requestId) {
        pendingForStudent(userId, requestId).resolve(LinkRequestStatus.DECLINED);
    }

    @Transactional(readOnly = true)
    public List<LinkView> linksOf(Long userId) {
        List<Student> list = links.findAllByUserIdAndActiveTrue(userId);
        Map<Long, User> byId = usersById(list.stream().map(Student::getPersonalId).collect(Collectors.toSet()));
        return list.stream().map(link -> view(link, byId.get(link.getPersonalId()))).toList();
    }

    /** Só o titular. Trava o vínculo: uma escrita do personal em andamento termina antes da revogação valer. */
    public LinkView setPermissions(Long userId, Long linkId, PermissionsRequest req) {
        Student link = links.lockOfUser(linkId, userId).orElseThrow(() -> new NotFoundException("Vínculo", linkId));
        Map<String, Boolean> before = flags(link);
        link.setPermissions(req.canViewMeasurements(), req.canEditMeasurements(), userId);
        if (req.anamnesis() != null) link.setAnamnesisScopes(req.anamnesis().toScopes(), userId);
        if (req.training() != null) link.setTrainingScopes(req.training().toScopes(), userId);
        if (req.anamnesisHistory() != null) link.setAnamnesisHistory(req.anamnesisHistory(), userId);
        links.flush();
        // v0.1.2: concessões e revogações ficam na trilha (só os nomes das permissões e o novo valor).
        Map<String, Boolean> changed = new java.util.TreeMap<>();
        flags(link).forEach((key, value) -> { if (!value.equals(before.get(key))) changed.put(key, value); });
        if (!changed.isEmpty()) {
            audit.record(userId, userId, AuditAction.PERMISSIONS_CHANGED, TrainingAudit.Ref.link(link.getId()),
                    Map.of("kind", "TRAINING", "changed", changed));
        }
        return view(link, users.findById(link.getPersonalId()).orElse(null));
    }

    /**
     * v0.1.2 — o aluno encerra o vínculo de treino. Permissões revogadas na hora; a conta do aluno continua ativa
     * (é dele); treinos prescritos, execuções e autoria ficam intactos. Um novo convite aceito reativa o vínculo
     * SEM nenhuma permissão.
     */
    public void end(Long userId, Long linkId) {
        Student link = links.lockOfUser(linkId, userId).orElseThrow(() -> new NotFoundException("Vínculo", linkId));
        link.end(userId, false);
        links.flush();
        audit.record(userId, userId, AuditAction.LINK_ENDED, TrainingAudit.Ref.link(link.getId()),
                Map.of("kind", "TRAINING", "endedBy", "STUDENT"));
    }

    private static Map<String, Boolean> flags(Student link) {
        Map<String, Boolean> map = new java.util.TreeMap<>();
        map.put("viewMeasurements", link.canViewMeasurements());
        map.put("editMeasurements", link.canEditMeasurements());
        map.put("anamnesisActivity", link.anamnesisScopes().activity());
        map.put("anamnesisHealth", link.anamnesisScopes().health());
        map.put("anamnesisNutrition", link.anamnesisScopes().nutrition());
        map.put("anamnesisHistory", link.canViewAnamnesisHistory());
        map.put("independentWorkouts", link.trainingScopes().independentWorkouts());
        map.put("trainingHistory", link.trainingScopes().history());
        map.put("trainingMetrics", link.trainingScopes().metrics());
        return map;
    }

    // ---------------------------------------------------------------- helpers

    private LinkRequest pendingForStudent(Long userId, Long requestId) {
        LinkRequest request = requests.lockForStudent(LinkKind.TRAINING, requestId, userId)
                .orElseThrow(() -> new NotFoundException("Solicitação", requestId));
        if (!request.isPending()) throw new ConflictException("Esta solicitação já foi respondida ou cancelada.");
        return request;
    }

    private LinkView view(Student link, User personal) {
        String updatedBy = link.getPermissionsUpdatedBy() == null ? null
                : users.findById(link.getPermissionsUpdatedBy()).map(User::getName).orElse(null);
        return new LinkView(link.getId(), party(personal), link.getOrigin(), link.getCreatedAt(),
                link.canViewMeasurements(), link.canEditMeasurements(), link.getPermissionsUpdatedAt(), updatedBy,
                link.anamnesisScopes(), link.trainingScopes(), link.canViewAnamnesisHistory());
    }

    private static SentRequest sent(LinkRequest r, User student) {
        return new SentRequest(r.getId(), party(student), r.getStatus(), r.getCreatedAt(), r.getRespondedAt());
    }

    private static Party party(User user) {
        return user == null ? new Party(null, null) : new Party(user.getName(), user.getUsername());
    }

    private Map<Long, User> usersById(Set<Long> ids) {
        return users.findAllById(ids).stream().collect(Collectors.toMap(User::getId, Function.identity()));
    }
}

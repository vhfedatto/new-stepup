package br.com.stepup.nutrition;

import br.com.stepup.anamnesis.AnamnesisDtos.SharedAnamnesis;
import br.com.stepup.anamnesis.AnamnesisScopes;
import br.com.stepup.anamnesis.AnamnesisService;
import br.com.stepup.anamnesis.AnamnesisStatus;
import br.com.stepup.common.exception.ConflictException;
import br.com.stepup.common.exception.NotFoundException;
import br.com.stepup.link.LinkDtos.Party;
import br.com.stepup.link.LinkDtos.SentRequest;
import br.com.stepup.link.LinkKind;
import br.com.stepup.link.LinkRequest;
import br.com.stepup.link.LinkRequestRepository;
import br.com.stepup.link.LinkRequestStatus;
import br.com.stepup.nutrition.NutritionDtos.*;
import br.com.stepup.profile.ProfileService;
import br.com.stepup.user.Role;
import br.com.stepup.user.User;
import br.com.stepup.user.UserRepository;
import br.com.stepup.user.Usernames;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Duration;
import java.time.Instant;
import java.util.*;
import java.util.function.Function;
import java.util.stream.Collectors;

/**
 * Vinculação aluno ↔ nutricionista (v0.1.1), com o MESMO fluxo e a MESMA tabela da vinculação de treino
 * (link_requests, kind = NUTRITION): busca restrita por @username de ALUNO ativo, resposta de "não encontrado"
 * idêntica para qualquer caso, uma pendente por par, só o aluno aceita/recusa, o profissional cancela.
 *
 * Diferenças, por finalidade:
 *  - o aceite cria/reativa um {@link NutritionLink} (não um vínculo de treino); o aluno pode ter, ao mesmo
 *    tempo, vínculos com personais e com nutricionistas, na mesma conta;
 *  - o vínculo nasce SEM permissão alguma; o aluno concede por escopo (medidas, atividade, saúde, alimentação);
 *  - o aluno pode encerrar o vínculo (revogação total e imediata); o nutricionista também;
 *  - o nutricionista não tem acesso a treinos/execuções por este vínculo.
 */
@Service
@Transactional
public class NutritionLinkService {

    private static final Duration RECENT = Duration.ofDays(30);

    private final LinkRequestRepository requests;
    private final NutritionLinkRepository links;
    private final NutritionistProfileRepository profiles;
    private final UserRepository users;
    private final AnamnesisService anamnesis;
    private final ProfileService fichas;

    public NutritionLinkService(LinkRequestRepository requests, NutritionLinkRepository links, NutritionistProfileRepository profiles,
                                UserRepository users, AnamnesisService anamnesis, ProfileService fichas) {
        this.requests = requests;
        this.links = links;
        this.profiles = profiles;
        this.users = users;
        this.anamnesis = anamnesis;
        this.fichas = fichas;
    }

    // ---------------------------------------------------------------- nutricionista: solicitações

    public SentRequest request(Long nutritionistId, String rawUsername) {
        User student = users.findByUsernameAndRoleAndActiveTrue(Usernames.normalize(rawUsername), Role.STUDENT)
                .orElseThrow(() -> new NotFoundException("Nenhum aluno encontrado com o @username informado."));
        if (links.existsByStudentUserIdAndNutritionistIdAndActiveTrue(student.getId(), nutritionistId)) {
            throw new ConflictException("Este aluno já está vinculado a você.");
        }
        if (requests.existsByKindAndPersonalIdAndStudentUserIdAndStatus(LinkKind.NUTRITION, nutritionistId, student.getId(), LinkRequestStatus.PENDING)) {
            throw new ConflictException("Já existe uma solicitação pendente para este aluno.");
        }
        LinkRequest saved = requests.saveAndFlush(new LinkRequest(LinkKind.NUTRITION, nutritionistId, student.getId()));
        return sent(saved, student);
    }

    @Transactional(readOnly = true)
    public List<SentRequest> sent(Long nutritionistId) {
        List<LinkRequest> list = requests.findRecentSent(LinkKind.NUTRITION, nutritionistId, Instant.now().minus(RECENT));
        Map<Long, User> byId = usersById(list.stream().map(LinkRequest::getStudentUserId).collect(Collectors.toSet()));
        return list.stream().map(r -> sent(r, byId.get(r.getStudentUserId()))).toList();
    }

    public SentRequest cancel(Long nutritionistId, Long requestId) {
        LinkRequest request = requests.lockForProfessional(LinkKind.NUTRITION, requestId, nutritionistId)
                .orElseThrow(() -> new NotFoundException("Solicitação", requestId));
        if (!request.isPending()) throw new ConflictException("Esta solicitação já foi respondida.");
        request.resolve(LinkRequestStatus.CANCELLED);
        return sent(request, users.findById(request.getStudentUserId()).orElse(null));
    }

    // ---------------------------------------------------------------- nutricionista: alunos vinculados

    @Transactional(readOnly = true)
    public List<ClientView> clients(Long nutritionistId) {
        List<NutritionLink> list = links.findAllByNutritionistIdAndActiveTrueOrderByLinkedAtDesc(nutritionistId);
        Map<Long, User> students = usersById(list.stream().map(NutritionLink::getStudentUserId).collect(Collectors.toSet()));
        // Status da anamnese só de quem concedeu algum escopo (os demais nem são consultados).
        Map<Long, AnamnesisStatus> statuses = anamnesis.statusOf(list.stream()
                .filter(l -> l.anamnesisScopes().any()).map(NutritionLink::getStudentUserId).toList());
        return list.stream()
                .filter(l -> students.containsKey(l.getStudentUserId()) && students.get(l.getStudentUserId()).isActive())
                .map(l -> client(l, students.get(l.getStudentUserId()), statuses.get(l.getStudentUserId())))
                .toList();
    }

    @Transactional(readOnly = true)
    public ClientDetail client(Long nutritionistId, Long linkId) {
        NutritionLink link = activeOf(nutritionistId, linkId);
        User student = activeStudent(link);
        AnamnesisStatus status = link.anamnesisScopes().any()
                ? anamnesis.statusOf(List.of(student.getId())).get(student.getId()) : null;
        return new ClientDetail(client(link, student, status),
                link.canViewMeasurements() ? fichas.currentProfileOf(student.getId()) : null);
    }

    /** Só a revisão vigente, só nos escopos concedidos a ESTE vínculo. */
    @Transactional(readOnly = true)
    public SharedAnamnesis clientAnamnesis(Long nutritionistId, Long linkId) {
        NutritionLink link = activeOf(nutritionistId, linkId);
        User student = activeStudent(link);
        return anamnesis.shared(student.getId(), link.anamnesisScopes());
    }

    /** O nutricionista encerra o acompanhamento: o acesso acaba na hora. */
    public void end(Long nutritionistId, Long linkId) {
        links.lockOfNutritionist(linkId, nutritionistId)
                .orElseThrow(() -> new NotFoundException("Aluno", linkId))
                .end(nutritionistId);
        links.flush();
    }

    // ---------------------------------------------------------------- aluno

    @Transactional(readOnly = true)
    public List<ReceivedRequest> received(Long userId) {
        List<LinkRequest> list = requests.findAllByKindAndStudentUserIdAndStatusOrderByCreatedAtDesc(LinkKind.NUTRITION, userId, LinkRequestStatus.PENDING);
        Map<Long, User> byId = usersById(list.stream().map(LinkRequest::getProfessionalId).collect(Collectors.toSet()));
        return list.stream()
                .filter(r -> isActiveNutritionist(byId.get(r.getProfessionalId())))
                .map(r -> new ReceivedRequest(r.getId(), professional(byId.get(r.getProfessionalId())), r.getCreatedAt()))
                .toList();
    }

    public StudentLinkView accept(Long userId, Long requestId) {
        LinkRequest request = pendingForStudent(userId, requestId);
        User nutritionist = users.findById(request.getProfessionalId()).filter(this::isActiveNutritionist)
                .orElseThrow(() -> new ConflictException("Este nutricionista não está mais disponível."));
        request.resolve(LinkRequestStatus.ACCEPTED);
        NutritionLink link = links.findByStudentUserIdAndNutritionistId(userId, nutritionist.getId())
                .map(existing -> {
                    if (!existing.isActive()) existing.reactivate();
                    return existing;
                })
                .orElseGet(() -> links.save(new NutritionLink(userId, nutritionist.getId())));
        links.flush();
        return view(link, nutritionist);
    }

    public void decline(Long userId, Long requestId) {
        pendingForStudent(userId, requestId).resolve(LinkRequestStatus.DECLINED);
    }

    @Transactional(readOnly = true)
    public List<StudentLinkView> linksOf(Long userId) {
        List<NutritionLink> list = links.findAllByStudentUserIdAndActiveTrueOrderByLinkedAtDesc(userId);
        Map<Long, User> byId = usersById(list.stream().map(NutritionLink::getNutritionistId).collect(Collectors.toSet()));
        return list.stream().map(l -> view(l, byId.get(l.getNutritionistId()))).toList();
    }

    /** Só o titular. Trava o vínculo: uma revogação vale a partir daqui para qualquer leitura seguinte. */
    public StudentLinkView setPermissions(Long userId, Long linkId, PermissionsRequest req) {
        NutritionLink link = links.lockOfStudent(linkId, userId).orElseThrow(() -> new NotFoundException("Vínculo", linkId));
        link.setPermissions(req.canViewMeasurements(), req.anamnesis().toScopes(), userId);
        links.flush();
        return view(link, users.findById(link.getNutritionistId()).orElse(null));
    }

    /** O aluno encerra o vínculo: revogação total e imediata (permissões zeradas, acesso 404 dali em diante). */
    public void revoke(Long userId, Long linkId) {
        links.lockOfStudent(linkId, userId).orElseThrow(() -> new NotFoundException("Vínculo", linkId)).end(userId);
        links.flush();
    }

    // ---------------------------------------------------------------- helpers

    private LinkRequest pendingForStudent(Long userId, Long requestId) {
        LinkRequest request = requests.lockForStudent(LinkKind.NUTRITION, requestId, userId)
                .orElseThrow(() -> new NotFoundException("Solicitação", requestId));
        if (!request.isPending()) throw new ConflictException("Esta solicitação já foi respondida ou cancelada.");
        return request;
    }

    private NutritionLink activeOf(Long nutritionistId, Long linkId) {
        return links.findByIdAndNutritionistIdAndActiveTrue(linkId, nutritionistId)
                .orElseThrow(() -> new NotFoundException("Aluno", linkId));
    }

    /** Conta do aluno desativada: o vínculo deixa de existir para o profissional. */
    private User activeStudent(NutritionLink link) {
        return users.findById(link.getStudentUserId()).filter(User::isActive)
                .orElseThrow(() -> new NotFoundException("Aluno", link.getId()));
    }

    private boolean isActiveNutritionist(User user) {
        return user != null && user.isActive() && user.getRole() == Role.NUTRITIONIST;
    }

    private ClientView client(NutritionLink link, User student, AnamnesisStatus status) {
        return new ClientView(link.getId(), party(student), link.getLinkedAt(), permissions(link), status);
    }

    private StudentLinkView view(NutritionLink link, User nutritionist) {
        String updatedBy = link.getPermissionsUpdatedBy() == null ? null
                : users.findById(link.getPermissionsUpdatedBy()).map(User::getName).orElse(null);
        return new StudentLinkView(link.getId(), professional(nutritionist), link.getLinkedAt(), permissions(link),
                link.getPermissionsUpdatedAt(), updatedBy);
    }

    private static Permissions permissions(NutritionLink link) {
        AnamnesisScopes scopes = link.anamnesisScopes();
        return new Permissions(link.canViewMeasurements(), scopes);
    }

    private Professional professional(User user) {
        if (user == null) return new Professional(null, null, null, false);
        String registration = profiles.findById(user.getId()).map(NutritionistProfile::getCouncilRegistration).orElse(null);
        return new Professional(user.getName(), user.getUsername(), registration, false);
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

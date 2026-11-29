package br.com.stepup.profile;

import br.com.stepup.common.exception.ConflictException;
import br.com.stepup.common.exception.NotFoundException;
import br.com.stepup.profile.BodyMeasurementRevision.Action;
import br.com.stepup.profile.dto.*;
import br.com.stepup.student.Student;
import br.com.stepup.student.StudentRepository;
import br.com.stepup.user.User;
import br.com.stepup.user.UserRepository;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.math.BigDecimal;
import java.time.DateTimeException;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.*;
import java.util.function.Function;
import java.util.stream.Collectors;
import java.util.stream.Stream;

/**
 * Ficha física e histórico de medidas.
 *
 * Acesso:
 *  - ALUNO (titular): lê e altera a própria ficha, sempre.
 *  - PERSONAL: só pelo vínculo ATIVO dele com o aluno, e só com a permissão do vínculo:
 *    ler exige can_view_measurements; escrever (registrar, corrigir, descartar) exige can_edit_measurements.
 *    Escritas do personal travam a linha do vínculo, então uma revogação simultânea não "passa por baixo".
 *
 * v1.1.1 — registrar ≠ corrigir:
 *  - REGISTRAR cria uma nova observação. Se já houver observação válida do mesmo tipo no mesmo dia, devolve
 *    409 SAME_DAY_MEASUREMENT, salvo se o cliente confirmar que é outra medição (allowSameDay).
 *  - CORRIGIR mantém o id e a data da observação e troca o valor; o anterior vai para a auditoria.
 *  - DESCARTAR tira a observação do valor atual e dos gráficos, mantendo-a no histórico com auditoria.
 */
@Service
@Transactional
public class ProfileService {

    static final ZoneId DEFAULT_ZONE = ZoneId.of("America/Sao_Paulo");

    private final StudentProfileRepository profiles;
    private final BodyMeasurementRepository measurements;
    private final BodyMeasurementRevisionRepository revisions;
    private final StudentRepository links;
    private final UserRepository users;

    public ProfileService(StudentProfileRepository profiles, BodyMeasurementRepository measurements,
                          BodyMeasurementRevisionRepository revisions, StudentRepository links, UserRepository users) {
        this.profiles = profiles;
        this.measurements = measurements;
        this.revisions = revisions;
        this.links = links;
        this.users = users;
    }

    // ---------------------------------------------------------------- aluno (titular)

    @Transactional(readOnly = true)
    public ProfileResponse ownProfile(Long userId) {
        return view(userId);
    }

    public ProfileResponse updateOwnProfile(Long userId, ProfileRequest req) {
        profileOf(userId).update(req.birthDate(), req.goal(), userId);
        return view(userId);
    }

    @Transactional(readOnly = true)
    public List<MeasurementResponse> ownMeasurements(Long userId) {
        return history(userId);
    }

    public Recorded addOwnMeasurement(Long userId, MeasurementRequest req, UUID requestId) {
        return record(userId, userId, MeasurementSource.STUDENT, req, requestId, true);
    }

    public MeasurementResponse correctOwnMeasurement(Long userId, Long measurementId, MeasurementCorrectionRequest req) {
        return correct(userId, measurementId, userId, MeasurementSource.STUDENT, req);
    }

    public MeasurementResponse discardOwnMeasurement(Long userId, Long measurementId) {
        return discard(userId, measurementId, userId, MeasurementSource.STUDENT);
    }

    // ---------------------------------------------------------------- personal (pelo vínculo)

    @Transactional(readOnly = true)
    public PersonalProfileResponse profileForPersonal(Long personalId, Long linkId) {
        Student link = activeLink(personalId, linkId);
        return new PersonalProfileResponse(link.canViewMeasurements(), link.canEditMeasurements(),
                link.canViewMeasurements() ? view(link.getUser().getId()) : null);
    }

    @Transactional(readOnly = true)
    public List<MeasurementResponse> measurementsForPersonal(Long personalId, Long linkId) {
        Student link = activeLink(personalId, linkId);
        requireView(link);
        return history(link.getUser().getId());
    }

    public PersonalProfileResponse updateProfileAsPersonal(Long personalId, Long linkId, ProfileRequest req) {
        Student link = lockedLink(personalId, linkId);
        requireEdit(link);
        profileOf(link.getUser().getId()).update(req.birthDate(), req.goal(), personalId);
        return new PersonalProfileResponse(true, true, view(link.getUser().getId()));
    }

    public Recorded addMeasurementAsPersonal(Long personalId, Long linkId, MeasurementRequest req, UUID requestId) {
        Student link = lockedLink(personalId, linkId);
        requireEdit(link);
        return record(link.getUser().getId(), personalId, MeasurementSource.PERSONAL, req, requestId, true);
    }

    public MeasurementResponse correctMeasurementAsPersonal(Long personalId, Long linkId, Long measurementId,
                                                            MeasurementCorrectionRequest req) {
        Student link = lockedLink(personalId, linkId);
        requireEdit(link);
        return correct(link.getUser().getId(), measurementId, personalId, MeasurementSource.PERSONAL, req);
    }

    public MeasurementResponse discardMeasurementAsPersonal(Long personalId, Long linkId, Long measurementId) {
        Student link = lockedLink(personalId, linkId);
        requireEdit(link);
        return discard(link.getUser().getId(), measurementId, personalId, MeasurementSource.PERSONAL);
    }

    /** Medidas iniciais no cadastro do aluno pelo personal (mesma transação do cadastro). */
    public void recordInitial(Long studentUserId, Long personalId, MeasurementRequest req) {
        if (req == null || (req.weightKg() == null && req.heightCm() == null)) return;
        record(studentUserId, personalId, MeasurementSource.PERSONAL, req, UUID.randomUUID(), false);
    }

    public void setInitialProfile(Long studentUserId, ProfileRequest req, Long personalId) {
        if (req == null || (req.birthDate() == null && req.goal() == null)) return;
        profileOf(studentUserId).update(req.birthDate(), req.goal(), personalId);
    }

    // ---------------------------------------------------------------- outros profissionais (v0.1.1)

    /**
     * Ficha atual (nascimento, objetivo, peso e altura vigentes) para um leitor JÁ AUTORIZADO por quem chama
     * (ex.: nutricionista com permissão de ver medidas no vínculo de nutrição). Mesma fonte de verdade do aluno
     * e do personal; somente leitura.
     */
    @Transactional(readOnly = true)
    public ProfileResponse currentProfileOf(Long userId) {
        return view(userId);
    }

    // ---------------------------------------------------------------- comum

    /** created = false quando a chave já tinha sido usada (resposta é a medida original). */
    public record Recorded(MeasurementResponse measurement, boolean created) {
    }

    private Recorded record(Long subjectUserId, Long recordedBy, MeasurementSource source, MeasurementRequest req,
                            UUID requestId, boolean checkSameDay) {
        if (req.weightKg() == null && req.heightCm() == null) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Informe o peso e/ou a altura.");
        }
        // Reenvio da MESMA intenção (duplo clique, retry): devolve a original antes de qualquer outra regra,
        // senão a própria medida gravada contaria como "mesmo dia".
        Optional<BodyMeasurement> replay = measurements.findByUserIdAndRequestId(subjectUserId, requestId);
        if (replay.isPresent()) return new Recorded(response(replay.get()), false);

        Instant measuredAt = req.measuredAt() != null ? req.measuredAt() : Instant.now();
        if (checkSameDay && !req.sameDayConfirmed()) {
            List<BodyMeasurement> sameDay = sameDay(subjectUserId, measuredAt, zone(req.timeZone()), req.weightKg() != null, req.heightCm() != null);
            if (!sameDay.isEmpty()) throw new SameDayMeasurementException(responses(sameDay));
        }
        boolean created = measurements.insertIfAbsent(subjectUserId, measuredAt, req.weightKg(), req.heightCm(),
                recordedBy, source.name(), requestId) == 1;
        BodyMeasurement saved = measurements.findByUserIdAndRequestId(subjectUserId, requestId)
                .orElseThrow(() -> new IllegalStateException("Medida não encontrada após o INSERT"));
        return new Recorded(response(saved), created);
    }

    /** Observações válidas do titular no mesmo dia local que contêm algum dos tipos informados. */
    private List<BodyMeasurement> sameDay(Long userId, Instant at, ZoneId zone, boolean weight, boolean height) {
        LocalDate day = at.atZone(zone).toLocalDate();
        Instant from = day.atStartOfDay(zone).toInstant();
        Instant to = day.plusDays(1).atStartOfDay(zone).toInstant();
        return measurements.findAllByUserIdAndDiscardedAtIsNullAndMeasuredAtGreaterThanEqualAndMeasuredAtLessThanOrderByMeasuredAtAscIdAsc(userId, from, to)
                .stream()
                .filter(m -> (weight && m.getWeightKg() != null) || (height && m.getHeightCm() != null))
                .toList();
    }

    private MeasurementResponse correct(Long subjectUserId, Long measurementId, Long byUserId, MeasurementSource source,
                                        MeasurementCorrectionRequest req) {
        if (req.weightKg() == null && req.heightCm() == null) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Informe o peso e/ou a altura.");
        }
        BodyMeasurement m = measurements.lockOfUser(measurementId, subjectUserId)
                .orElseThrow(() -> new NotFoundException("Medida", measurementId));
        if (m.isDiscarded()) throw new ConflictException("Esta medida foi descartada e não pode mais ser corrigida.");
        // Mesmos valores (reenvio, duplo clique): nada muda e nenhuma auditoria é criada.
        if (sameValue(m.getWeightKg(), req.weightKg()) && sameValue(m.getHeightCm(), req.heightCm())) return response(m);

        Instant now = Instant.now();
        revisions.save(new BodyMeasurementRevision(m, Action.CORRECTED, req.weightKg(), req.heightCm(), byUserId, source, now));
        m.correct(req.weightKg(), req.heightCm(), byUserId, now);
        measurements.saveAndFlush(m);
        return response(m);
    }

    private MeasurementResponse discard(Long subjectUserId, Long measurementId, Long byUserId, MeasurementSource source) {
        BodyMeasurement m = measurements.lockOfUser(measurementId, subjectUserId)
                .orElseThrow(() -> new NotFoundException("Medida", measurementId));
        if (m.isDiscarded()) return response(m); // idempotente
        Instant now = Instant.now();
        revisions.save(new BodyMeasurementRevision(m, Action.DISCARDED, null, null, byUserId, source, now));
        m.discard(byUserId, now);
        measurements.saveAndFlush(m);
        return response(m);
    }

    private static boolean sameValue(BigDecimal a, BigDecimal b) {
        return a == null ? b == null : b != null && a.compareTo(b) == 0;
    }

    ProfileResponse view(Long userId) {
        User user = users.findById(userId).orElseThrow(() -> new NotFoundException("Aluno", userId));
        Optional<StudentProfile> profile = profiles.findById(userId);
        Optional<BodyMeasurement> weight = measurements.findFirstByUserIdAndDiscardedAtIsNullAndWeightKgIsNotNullOrderByMeasuredAtDescIdDesc(userId);
        Optional<BodyMeasurement> height = measurements.findFirstByUserIdAndDiscardedAtIsNullAndHeightCmIsNotNullOrderByMeasuredAtDescIdDesc(userId);
        return new ProfileResponse(
                user.getId(), user.getName(), user.getUsername(),
                profile.map(StudentProfile::getBirthDate).orElse(null),
                profile.map(StudentProfile::getGoal).orElse(null),
                profile.map(StudentProfile::getUpdatedAt).orElse(null),
                profile.map(StudentProfile::getUpdatedBy).map(this::nameOf).orElse(null),
                new ProfileResponse.Current(
                        weight.map(BodyMeasurement::getWeightKg).orElse(null), weight.map(BodyMeasurement::getMeasuredAt).orElse(null),
                        height.map(BodyMeasurement::getHeightCm).orElse(null), height.map(BodyMeasurement::getMeasuredAt).orElse(null)));
    }

    private List<MeasurementResponse> history(Long userId) {
        return responses(measurements.findAllByUserIdOrderByMeasuredAtDescIdDesc(userId));
    }

    private MeasurementResponse response(BodyMeasurement m) {
        return responses(List.of(m)).get(0);
    }

    /** Monta as respostas com as revisões e os nomes dos autores em duas consultas (sem N+1). */
    private List<MeasurementResponse> responses(List<BodyMeasurement> list) {
        if (list.isEmpty()) return List.of();
        Map<Long, List<BodyMeasurementRevision>> byMeasurement = revisions
                .findAllByMeasurementIdInOrderByRevisedAtAscIdAsc(list.stream().map(BodyMeasurement::getId).toList())
                .stream().collect(Collectors.groupingBy(BodyMeasurementRevision::getMeasurementId, LinkedHashMap::new, Collectors.toList()));
        Set<Long> authorIds = Stream.concat(
                list.stream().flatMap(m -> Stream.of(m.getRecordedBy(), m.getRevisedBy(), m.getDiscardedBy())),
                byMeasurement.values().stream().flatMap(List::stream).map(BodyMeasurementRevision::getRevisedBy))
                .filter(Objects::nonNull).collect(Collectors.toSet());
        Map<Long, String> names = users.findAllById(authorIds).stream().collect(Collectors.toMap(User::getId, User::getName));
        Function<Long, String> nameOf = names::get;
        return list.stream().map(m -> MeasurementResponse.from(m, byMeasurement.getOrDefault(m.getId(), List.of()), nameOf)).toList();
    }

    private StudentProfile profileOf(Long userId) {
        return profiles.findById(userId).orElseGet(() -> profiles.save(new StudentProfile(userId)));
    }

    private String nameOf(Long userId) {
        return users.findById(userId).map(User::getName).orElse(null);
    }

    private static ZoneId zone(String tz) {
        if (tz == null || tz.isBlank()) return DEFAULT_ZONE;
        try {
            return ZoneId.of(tz);
        } catch (DateTimeException e) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Fuso horário inválido");
        }
    }

    private Student activeLink(Long personalId, Long linkId) {
        return links.findByIdAndPersonalIdAndActiveTrue(linkId, personalId)
                .orElseThrow(() -> new NotFoundException("Aluno", linkId));
    }

    private Student lockedLink(Long personalId, Long linkId) {
        return links.lockOwned(linkId, personalId).orElseThrow(() -> new NotFoundException("Aluno", linkId));
    }

    private static void requireView(Student link) {
        if (!link.canViewMeasurements()) {
            throw new AccessDeniedException("O aluno não autorizou a visualização da ficha física.");
        }
    }

    private static void requireEdit(Student link) {
        if (!link.canEditMeasurements()) {
            throw new AccessDeniedException("O aluno não autorizou a edição da ficha física.");
        }
    }
}

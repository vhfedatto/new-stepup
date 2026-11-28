package br.com.stepup.profile;

import br.com.stepup.common.exception.NotFoundException;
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

import java.time.Instant;
import java.util.*;
import java.util.stream.Collectors;

/**
 * Ficha física e histórico de medidas.
 *
 * Acesso:
 *  - ALUNO (titular): lê e altera a própria ficha, sempre.
 *  - PERSONAL: só pelo vínculo ATIVO dele com o aluno, e só com a permissão do vínculo:
 *    ler exige can_view_measurements; escrever exige can_edit_measurements (403 caso contrário).
 *    Escritas do personal travam a linha do vínculo, então uma revogação simultânea não "passa por baixo".
 */
@Service
@Transactional
public class ProfileService {

    private final StudentProfileRepository profiles;
    private final BodyMeasurementRepository measurements;
    private final StudentRepository links;
    private final UserRepository users;

    public ProfileService(StudentProfileRepository profiles, BodyMeasurementRepository measurements,
                          StudentRepository links, UserRepository users) {
        this.profiles = profiles;
        this.measurements = measurements;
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
        return record(userId, userId, MeasurementSource.STUDENT, req, requestId);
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
        return record(link.getUser().getId(), personalId, MeasurementSource.PERSONAL, req, requestId);
    }

    /** Medidas iniciais no cadastro do aluno pelo personal (mesma transação do cadastro). */
    public void recordInitial(Long studentUserId, Long personalId, MeasurementRequest req) {
        if (req == null || (req.weightKg() == null && req.heightCm() == null)) return;
        record(studentUserId, personalId, MeasurementSource.PERSONAL, req, UUID.randomUUID());
    }

    public void setInitialProfile(Long studentUserId, ProfileRequest req, Long personalId) {
        if (req == null || (req.birthDate() == null && req.goal() == null)) return;
        profileOf(studentUserId).update(req.birthDate(), req.goal(), personalId);
    }

    // ---------------------------------------------------------------- comum

    /** created = false quando a chave já tinha sido usada (resposta é a medida original). */
    public record Recorded(MeasurementResponse measurement, boolean created) {
    }

    private Recorded record(Long subjectUserId, Long recordedBy, MeasurementSource source, MeasurementRequest req, UUID requestId) {
        if (req.weightKg() == null && req.heightCm() == null) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Informe o peso e/ou a altura.");
        }
        Instant measuredAt = req.measuredAt() != null ? req.measuredAt() : Instant.now();
        boolean created = measurements.insertIfAbsent(subjectUserId, measuredAt, req.weightKg(), req.heightCm(),
                recordedBy, source.name(), requestId) == 1;
        BodyMeasurement saved = measurements.findByUserIdAndRequestId(subjectUserId, requestId)
                .orElseThrow(() -> new IllegalStateException("Medida não encontrada após o INSERT"));
        return new Recorded(MeasurementResponse.from(saved, nameOf(saved.getRecordedBy())), created);
    }

    ProfileResponse view(Long userId) {
        User user = users.findById(userId).orElseThrow(() -> new NotFoundException("Aluno", userId));
        Optional<StudentProfile> profile = profiles.findById(userId);
        Optional<BodyMeasurement> weight = measurements.findFirstByUserIdAndWeightKgIsNotNullOrderByMeasuredAtDescIdDesc(userId);
        Optional<BodyMeasurement> height = measurements.findFirstByUserIdAndHeightCmIsNotNullOrderByMeasuredAtDescIdDesc(userId);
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
        List<BodyMeasurement> list = measurements.findAllByUserIdOrderByMeasuredAtDescIdDesc(userId);
        Map<Long, String> names = users.findAllById(list.stream().map(BodyMeasurement::getRecordedBy).collect(Collectors.toSet()))
                .stream().collect(Collectors.toMap(User::getId, User::getName));
        return list.stream().map(m -> MeasurementResponse.from(m, names.get(m.getRecordedBy()))).toList();
    }

    private StudentProfile profileOf(Long userId) {
        return profiles.findById(userId).orElseGet(() -> profiles.save(new StudentProfile(userId)));
    }

    private String nameOf(Long userId) {
        return users.findById(userId).map(User::getName).orElse(null);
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

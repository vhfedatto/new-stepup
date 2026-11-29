package br.com.stepup.profile;

import br.com.stepup.common.security.CurrentPersonalProvider;
import br.com.stepup.profile.dto.MeasurementCorrectionRequest;
import br.com.stepup.profile.dto.MeasurementRequest;
import br.com.stepup.profile.dto.MeasurementResponse;
import br.com.stepup.profile.dto.PersonalProfileResponse;
import br.com.stepup.profile.dto.ProfileRequest;
import jakarta.validation.Valid;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.UUID;

import static br.com.stepup.workout.StudentWorkoutController.IDEMPOTENCY_KEY;

/**
 * Ficha vista pelo personal, sempre pelo vínculo ({id} = id do aluno na lista do personal).
 * Leitura exige a permissão de visualização do vínculo; escrita, a de edição (403 caso contrário).
 */
@RestController
@RequestMapping("/students/{id}")
public class StudentProfileController {

    private final ProfileService service;
    private final CurrentPersonalProvider currentPersonal;

    public StudentProfileController(ProfileService service, CurrentPersonalProvider currentPersonal) {
        this.service = service;
        this.currentPersonal = currentPersonal;
    }

    @GetMapping("/profile")
    public PersonalProfileResponse profile(@PathVariable Long id) {
        return service.profileForPersonal(currentPersonal.getCurrentPersonalId(), id);
    }

    @PutMapping("/profile")
    public PersonalProfileResponse update(@PathVariable Long id, @Valid @RequestBody ProfileRequest request) {
        return service.updateProfileAsPersonal(currentPersonal.getCurrentPersonalId(), id, request);
    }

    @GetMapping("/measurements")
    public List<MeasurementResponse> measurements(@PathVariable Long id) {
        return service.measurementsForPersonal(currentPersonal.getCurrentPersonalId(), id);
    }

    @PostMapping("/measurements")
    public ResponseEntity<MeasurementResponse> add(@PathVariable Long id, @Valid @RequestBody MeasurementRequest request,
                                                   @RequestHeader(IDEMPOTENCY_KEY) UUID requestId) {
        return MeProfileController.respond(service.addMeasurementAsPersonal(currentPersonal.getCurrentPersonalId(), id, request, requestId));
    }

    /** v1.1.1 — corrigir/descartar exigem a permissão de edição do vínculo (revogada = 403). */
    @PutMapping("/measurements/{measurementId}")
    public MeasurementResponse correct(@PathVariable Long id, @PathVariable Long measurementId,
                                       @Valid @RequestBody MeasurementCorrectionRequest request) {
        return service.correctMeasurementAsPersonal(currentPersonal.getCurrentPersonalId(), id, measurementId, request);
    }

    @PostMapping("/measurements/{measurementId}/discard")
    public MeasurementResponse discard(@PathVariable Long id, @PathVariable Long measurementId) {
        return service.discardMeasurementAsPersonal(currentPersonal.getCurrentPersonalId(), id, measurementId);
    }
}

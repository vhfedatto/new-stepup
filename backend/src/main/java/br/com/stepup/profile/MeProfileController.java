package br.com.stepup.profile;

import br.com.stepup.common.security.CurrentUserProvider;
import br.com.stepup.profile.dto.MeasurementCorrectionRequest;
import br.com.stepup.profile.dto.MeasurementRequest;
import br.com.stepup.profile.dto.MeasurementResponse;
import br.com.stepup.profile.dto.ProfileRequest;
import br.com.stepup.profile.dto.ProfileResponse;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.UUID;

import static br.com.stepup.workout.StudentWorkoutController.IDEMPOTENCY_KEY;
import static br.com.stepup.workout.StudentWorkoutController.REPLAYED;

/** Ficha do aluno logado (titular). /me/** é restrito ao papel STUDENT no SecurityConfig. */
@RestController
@RequestMapping("/me")
public class MeProfileController {

    private final ProfileService service;
    private final CurrentUserProvider currentUser;

    public MeProfileController(ProfileService service, CurrentUserProvider currentUser) {
        this.service = service;
        this.currentUser = currentUser;
    }

    @GetMapping("/profile")
    public ProfileResponse profile() {
        return service.ownProfile(currentUser.getCurrentUser().id());
    }

    @PutMapping("/profile")
    public ProfileResponse update(@Valid @RequestBody ProfileRequest request) {
        return service.updateOwnProfile(currentUser.getCurrentUser().id(), request);
    }

    @GetMapping("/measurements")
    public List<MeasurementResponse> measurements() {
        return service.ownMeasurements(currentUser.getCurrentUser().id());
    }

    /** Header {@code Idempotency-Key}: reenvio com a mesma chave devolve a medida original (200 + Idempotent-Replayed). */
    @PostMapping("/measurements")
    public ResponseEntity<MeasurementResponse> add(@Valid @RequestBody MeasurementRequest request,
                                                   @RequestHeader(IDEMPOTENCY_KEY) UUID requestId) {
        return respond(service.addOwnMeasurement(currentUser.getCurrentUser().id(), request, requestId));
    }

    /** v1.1.1 — corrige a observação (mesmo id e data); o valor anterior fica na auditoria. */
    @PutMapping("/measurements/{measurementId}")
    public MeasurementResponse correct(@PathVariable Long measurementId, @Valid @RequestBody MeasurementCorrectionRequest request) {
        return service.correctOwnMeasurement(currentUser.getCurrentUser().id(), measurementId, request);
    }

    /** v1.1.1 — descarta a observação (sai do valor atual e dos gráficos; continua no histórico). Idempotente. */
    @PostMapping("/measurements/{measurementId}/discard")
    public MeasurementResponse discard(@PathVariable Long measurementId) {
        return service.discardOwnMeasurement(currentUser.getCurrentUser().id(), measurementId);
    }

    static ResponseEntity<MeasurementResponse> respond(ProfileService.Recorded result) {
        return result.created()
                ? ResponseEntity.status(HttpStatus.CREATED).body(result.measurement())
                : ResponseEntity.ok().header(REPLAYED, "true").body(result.measurement());
    }
}

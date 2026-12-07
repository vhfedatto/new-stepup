package br.com.stepup.history;

import br.com.stepup.common.security.CurrentPersonalProvider;
import br.com.stepup.common.security.CurrentUserProvider;
import br.com.stepup.execution.CorrectionService;
import br.com.stepup.execution.dto.CorrectionRequest;
import br.com.stepup.history.HistoryDtos.ExecutionDetail;
import br.com.stepup.history.HistoryDtos.HistoryPage;
import jakarta.validation.Valid;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.web.bind.annotation.*;

import java.time.LocalDate;

/**
 * v0.1.2 — histórico. Filtros: ?from=AAAA-MM-DD&to=AAAA-MM-DD&exerciseId=&workoutId=&origin=PRESCRIBED|INDEPENDENT
 * &page=0&size=20&tz=America/Sao_Paulo. Papéis no SecurityConfig: /me/** = STUDENT; /students/** = PERSONAL.
 */
public final class HistoryControllers {

    private HistoryControllers() {
    }

    @RestController
    public static class StudentSide {
        private final HistoryService service;
        private final CorrectionService corrections;
        private final CurrentUserProvider currentUser;

        public StudentSide(HistoryService service, CorrectionService corrections, CurrentUserProvider currentUser) {
            this.service = service;
            this.corrections = corrections;
            this.currentUser = currentUser;
        }

        @GetMapping("/me/history")
        public HistoryPage history(@RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
                                   @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to,
                                   @RequestParam(required = false) Long exerciseId, @RequestParam(required = false) Long workoutId,
                                   @RequestParam(required = false) String origin, @RequestParam(required = false) Integer page,
                                   @RequestParam(required = false) Integer size, @RequestParam(required = false) String tz) {
            return service.page(HistoryService.forStudent(userId()),
                    new HistoryService.Filter(from, to, exerciseId, workoutId, origin, page, size, tz));
        }

        @GetMapping("/me/executions/{id}")
        public ExecutionDetail detail(@PathVariable Long id) {
            return service.detail(HistoryService.forStudent(userId()), id);
        }

        /** Correção auditada de uma execução concluída (valor anterior, novo, motivo, autor e data ficam registrados). */
        @PostMapping("/me/executions/{id}/corrections")
        public ExecutionDetail correct(@PathVariable Long id, @Valid @RequestBody CorrectionRequest request) {
            corrections.correct(userId(), id, request);
            return service.detail(HistoryService.forStudent(userId()), id);
        }

        private Long userId() {
            return currentUser.getCurrentUser().id();
        }
    }

    /** {id} = vínculo (aluno na lista do personal). Somente leitura. */
    @RestController
    @RequestMapping("/students/{id}")
    public static class PersonalSide {
        private final HistoryService service;
        private final CurrentPersonalProvider currentPersonal;

        public PersonalSide(HistoryService service, CurrentPersonalProvider currentPersonal) {
            this.service = service;
            this.currentPersonal = currentPersonal;
        }

        @GetMapping("/history")
        public HistoryPage history(@PathVariable Long id,
                                   @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
                                   @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to,
                                   @RequestParam(required = false) Long exerciseId, @RequestParam(required = false) Long workoutId,
                                   @RequestParam(required = false) String origin, @RequestParam(required = false) Integer page,
                                   @RequestParam(required = false) Integer size, @RequestParam(required = false) String tz) {
            return service.page(service.forPersonal(currentPersonal.getCurrentPersonalId(), id),
                    new HistoryService.Filter(from, to, exerciseId, workoutId, origin, page, size, tz));
        }

        @GetMapping("/executions/{executionId}")
        public ExecutionDetail detail(@PathVariable Long id, @PathVariable Long executionId) {
            return service.detail(service.forPersonal(currentPersonal.getCurrentPersonalId(), id), executionId);
        }
    }
}

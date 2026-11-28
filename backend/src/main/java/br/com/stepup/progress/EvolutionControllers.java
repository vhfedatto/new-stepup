package br.com.stepup.progress;

import br.com.stepup.common.security.CurrentPersonalProvider;
import br.com.stepup.common.security.CurrentUserProvider;
import org.springframework.web.bind.annotation.*;

/** ?range=30d|90d|all (padrão 90d) e ?tz= (IANA, padrão America/Sao_Paulo). */
public final class EvolutionControllers {

    private EvolutionControllers() {
    }

    @RestController
    @RequestMapping("/me/evolution")
    public static class StudentSide {
        private final EvolutionService service;
        private final CurrentUserProvider currentUser;

        public StudentSide(EvolutionService service, CurrentUserProvider currentUser) {
            this.service = service;
            this.currentUser = currentUser;
        }

        @GetMapping
        public EvolutionResponse evolution(@RequestParam(required = false) String range, @RequestParam(required = false) String tz) {
            return service.forStudent(currentUser.getCurrentUser().id(), range, tz);
        }
    }

    @RestController
    @RequestMapping("/students/{id}/evolution")
    public static class PersonalSide {
        private final EvolutionService service;
        private final CurrentPersonalProvider currentPersonal;

        public PersonalSide(EvolutionService service, CurrentPersonalProvider currentPersonal) {
            this.service = service;
            this.currentPersonal = currentPersonal;
        }

        @GetMapping
        public EvolutionResponse evolution(@PathVariable Long id, @RequestParam(required = false) String range,
                                           @RequestParam(required = false) String tz) {
            return service.forPersonal(currentPersonal.getCurrentPersonalId(), id, range, tz);
        }
    }
}

package br.com.stepup.link;

import br.com.stepup.common.security.CurrentPersonalProvider;
import br.com.stepup.common.security.CurrentUserProvider;
import br.com.stepup.link.LinkDtos.*;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.*;

import java.util.List;

/** Rotas de vinculação. Papéis no SecurityConfig: /link-requests/** = PERSONAL; /me/** = STUDENT. */
public final class LinkControllers {

    private LinkControllers() {
    }

    @RestController
    @RequestMapping("/link-requests")
    public static class PersonalSide {
        private final LinkService service;
        private final CurrentPersonalProvider currentPersonal;

        public PersonalSide(LinkService service, CurrentPersonalProvider currentPersonal) {
            this.service = service;
            this.currentPersonal = currentPersonal;
        }

        @PostMapping
        @ResponseStatus(HttpStatus.CREATED)
        public SentRequest request(@Valid @RequestBody CreateLinkRequest body) {
            return service.request(currentPersonal.getCurrentPersonalId(), body.username());
        }

        @GetMapping
        public List<SentRequest> sent() {
            return service.sent(currentPersonal.getCurrentPersonalId());
        }

        /** Cancela uma solicitação ainda pendente. */
        @PostMapping("/{id}/cancel")
        public SentRequest cancel(@PathVariable Long id) {
            return service.cancel(currentPersonal.getCurrentPersonalId(), id);
        }
    }

    @RestController
    @RequestMapping("/me")
    public static class StudentSide {
        private final LinkService service;
        private final CurrentUserProvider currentUser;

        public StudentSide(LinkService service, CurrentUserProvider currentUser) {
            this.service = service;
            this.currentUser = currentUser;
        }

        /** Solicitações pendentes recebidas (aviso dentro do app). */
        @GetMapping("/link-requests")
        public List<ReceivedRequest> received() {
            return service.received(userId());
        }

        @PostMapping("/link-requests/{id}/accept")
        public LinkView accept(@PathVariable Long id) {
            return service.accept(userId(), id);
        }

        @PostMapping("/link-requests/{id}/decline")
        @ResponseStatus(HttpStatus.NO_CONTENT)
        public void decline(@PathVariable Long id) {
            service.decline(userId(), id);
        }

        @GetMapping("/links")
        public List<LinkView> links() {
            return service.linksOf(userId());
        }

        @PutMapping("/links/{id}/permissions")
        public LinkView permissions(@PathVariable Long id, @Valid @RequestBody PermissionsRequest body) {
            return service.setPermissions(userId(), id, body);
        }

        /** v0.1.2 — o aluno encerra o vínculo de treino (permissões revogadas na hora; dados preservados). */
        @PostMapping("/links/{id}/end")
        @ResponseStatus(HttpStatus.NO_CONTENT)
        public void end(@PathVariable Long id) {
            service.end(userId(), id);
        }

        private Long userId() {
            return currentUser.getCurrentUser().id();
        }
    }
}

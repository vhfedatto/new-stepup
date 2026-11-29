package br.com.stepup.nutrition;

import br.com.stepup.anamnesis.AnamnesisDtos.SharedAnamnesis;
import br.com.stepup.common.security.CurrentNutritionistProvider;
import br.com.stepup.common.security.CurrentUserProvider;
import br.com.stepup.link.LinkDtos.CreateLinkRequest;
import br.com.stepup.link.LinkDtos.SentRequest;
import br.com.stepup.nutrition.NutritionDtos.*;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.*;

import java.util.List;

/**
 * Rotas da Nutrição (v0.1.1). Papéis no SecurityConfig: /nutrition/** = NUTRITIONIST; /me/** = STUDENT.
 * O id do profissional/aluno vem SEMPRE do token; ids na URL são de vínculo/solicitação e são conferidos
 * contra o dono (de outra pessoa = 404).
 */
public final class NutritionControllers {

    private NutritionControllers() {
    }

    @RestController
    @RequestMapping("/nutrition")
    public static class NutritionistSide {
        private final NutritionLinkService links;
        private final NutritionistProfileService profiles;
        private final CurrentNutritionistProvider current;

        public NutritionistSide(NutritionLinkService links, NutritionistProfileService profiles, CurrentNutritionistProvider current) {
            this.links = links;
            this.profiles = profiles;
            this.current = current;
        }

        @GetMapping("/profile")
        public ProfileView profile() {
            return profiles.get(me());
        }

        @PutMapping("/profile")
        public ProfileView updateProfile(@Valid @RequestBody ProfileUpdate body) {
            return profiles.update(me(), body);
        }

        @PostMapping("/link-requests")
        @ResponseStatus(HttpStatus.CREATED)
        public SentRequest request(@Valid @RequestBody CreateLinkRequest body) {
            return links.request(me(), body.username());
        }

        @GetMapping("/link-requests")
        public List<SentRequest> sent() {
            return links.sent(me());
        }

        @PostMapping("/link-requests/{id}/cancel")
        public SentRequest cancel(@PathVariable Long id) {
            return links.cancel(me(), id);
        }

        @GetMapping("/clients")
        public List<ClientView> clients() {
            return links.clients(me());
        }

        @GetMapping("/clients/{id}")
        public ClientDetail client(@PathVariable Long id) {
            return links.client(me(), id);
        }

        @GetMapping("/clients/{id}/anamnesis")
        public SharedAnamnesis anamnesis(@PathVariable Long id) {
            return links.clientAnamnesis(me(), id);
        }

        @PostMapping("/clients/{id}/end")
        @ResponseStatus(HttpStatus.NO_CONTENT)
        public void end(@PathVariable Long id) {
            links.end(me(), id);
        }

        private Long me() {
            return current.getCurrentNutritionistId();
        }
    }

    @RestController
    @RequestMapping("/me/nutrition")
    public static class StudentSide {
        private final NutritionLinkService links;
        private final CurrentUserProvider currentUser;

        public StudentSide(NutritionLinkService links, CurrentUserProvider currentUser) {
            this.links = links;
            this.currentUser = currentUser;
        }

        @GetMapping("/link-requests")
        public List<ReceivedRequest> received() {
            return links.received(me());
        }

        @PostMapping("/link-requests/{id}/accept")
        public StudentLinkView accept(@PathVariable Long id) {
            return links.accept(me(), id);
        }

        @PostMapping("/link-requests/{id}/decline")
        @ResponseStatus(HttpStatus.NO_CONTENT)
        public void decline(@PathVariable Long id) {
            links.decline(me(), id);
        }

        @GetMapping("/links")
        public List<StudentLinkView> linksOf() {
            return links.linksOf(me());
        }

        @PutMapping("/links/{id}/permissions")
        public StudentLinkView permissions(@PathVariable Long id, @Valid @RequestBody PermissionsRequest body) {
            return links.setPermissions(me(), id, body);
        }

        @PostMapping("/links/{id}/revoke")
        @ResponseStatus(HttpStatus.NO_CONTENT)
        public void revoke(@PathVariable Long id) {
            links.revoke(me(), id);
        }

        private Long me() {
            return currentUser.getCurrentUser().id();
        }
    }
}

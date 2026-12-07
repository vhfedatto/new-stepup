package br.com.stepup.anamnesis;

import br.com.stepup.anamnesis.AnamnesisDtos.*;
import br.com.stepup.common.exception.NotFoundException;
import br.com.stepup.common.security.CurrentPersonalProvider;
import br.com.stepup.common.security.CurrentUserProvider;
import br.com.stepup.student.Student;
import br.com.stepup.student.StudentRepository;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.List;

/**
 * Rotas da anamnese (v0.1.1). Papéis no SecurityConfig: /me/** = STUDENT; /students/** = PERSONAL.
 * O titular é SEMPRE o usuário do token: não existe rota com id de aluno para ler/escrever a própria anamnese.
 */
public final class AnamnesisControllers {

    private AnamnesisControllers() {
    }

    @RestController
    @RequestMapping("/me/anamnesis")
    public static class Owner {
        private final AnamnesisService service;
        private final CurrentUserProvider currentUser;

        public Owner(AnamnesisService service, CurrentUserProvider currentUser) {
            this.service = service;
            this.currentUser = currentUser;
        }

        @GetMapping
        public State get() {
            return service.state(userId());
        }

        /** Iniciar: 201 na primeira vez; 200 com o estado existente se já iniciada (idempotente). */
        @PostMapping
        public ResponseEntity<State> start() {
            AnamnesisService.Started started = service.start(userId());
            return ResponseEntity.status(started.created() ? HttpStatus.CREATED : HttpStatus.OK).body(started.state());
        }

        @PutMapping("/draft")
        public State saveDraft(@Valid @RequestBody DraftRequest request) {
            return service.saveDraft(userId(), request);
        }

        @DeleteMapping("/draft")
        public State discardDraft(@RequestParam long expectedVersion) {
            return service.discardDraft(userId(), expectedVersion);
        }

        @PostMapping("/submit")
        public State submit(@Valid @RequestBody SubmitRequest request) {
            return service.submit(userId(), request);
        }

        @GetMapping("/revisions")
        public List<RevisionSummary> revisions() {
            return service.revisions(userId());
        }

        @GetMapping("/revisions/{number}")
        public RevisionDetail revision(@PathVariable int number) {
            return service.revision(userId(), number);
        }

        /** Exclusão a pedido do titular: apaga rascunho e revisões (fica só o registro do atendimento). */
        @DeleteMapping
        @ResponseStatus(HttpStatus.NO_CONTENT)
        public void erase() {
            service.erase(userId());
        }

        private Long userId() {
            return currentUser.getCurrentUser().id();
        }
    }

    /** Personal: só pelo vínculo ATIVO dele ({id} = id do aluno na lista do personal) e só nos escopos concedidos. */
    @RestController
    @RequestMapping("/students/{id}/anamnesis")
    public static class Personal {
        private final AnamnesisService service;
        private final StudentRepository links;
        private final CurrentPersonalProvider currentPersonal;

        public Personal(AnamnesisService service, StudentRepository links, CurrentPersonalProvider currentPersonal) {
            this.service = service;
            this.links = links;
            this.currentPersonal = currentPersonal;
        }

        @GetMapping
        public SharedAnamnesis get(@PathVariable Long id) {
            Student link = links.findByIdAndPersonalIdAndActiveTrue(id, currentPersonal.getCurrentPersonalId())
                    .orElseThrow(() -> new NotFoundException("Aluno", id));
            return service.shared(link.getUser().getId(), link.anamnesisScopes());
        }

        /** v0.1.2 — versões anteriores, só com a permissão específica e nos escopos concedidos. */
        public record SharedRevisions(boolean shared, List<SharedAnamnesis> revisions) {
        }

        @GetMapping("/revisions")
        public SharedRevisions revisions(@PathVariable Long id) {
            Student link = links.findByIdAndPersonalIdAndActiveTrue(id, currentPersonal.getCurrentPersonalId())
                    .orElseThrow(() -> new NotFoundException("Aluno", id));
            if (!link.canViewAnamnesisHistory() || !link.anamnesisScopes().any()) return new SharedRevisions(false, List.of());
            return new SharedRevisions(true, service.sharedRevisions(link.getUser().getId(), link.anamnesisScopes()));
        }
    }
}

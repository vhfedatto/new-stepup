package br.com.stepup.account;

import br.com.stepup.account.dto.AccountRequest;
import br.com.stepup.account.dto.AccountResponse;
import br.com.stepup.common.security.CurrentUserProvider;
import jakarta.validation.Valid;
import org.springframework.web.bind.annotation.*;

/** v1.1.1 — "Meu perfil" de qualquer papel autenticado (SecurityConfig: anyRequest().authenticated()). */
@RestController
@RequestMapping("/account")
public class AccountController {

    private final AccountService service;
    private final CurrentUserProvider currentUser;

    public AccountController(AccountService service, CurrentUserProvider currentUser) {
        this.service = service;
        this.currentUser = currentUser;
    }

    @GetMapping
    public AccountResponse get() {
        return service.get(currentUser.getCurrentUser().id());
    }

    @PutMapping
    public AccountResponse update(@Valid @RequestBody AccountRequest request) {
        return service.update(currentUser.getCurrentUser().id(), request);
    }
}

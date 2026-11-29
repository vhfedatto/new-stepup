package br.com.stepup.auth;

import br.com.stepup.auth.dto.LoginRequest;
import br.com.stepup.auth.dto.LoginResponse;
import br.com.stepup.auth.dto.RegisterRequest;
import br.com.stepup.auth.dto.UserResponse;
import br.com.stepup.common.security.CurrentUserProvider;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/auth")
public class AuthController {

    private final AuthService service;
    private final CurrentUserProvider currentUser;

    public AuthController(AuthService service, CurrentUserProvider currentUser) {
        this.service = service;
        this.currentUser = currentUser;
    }

    @PostMapping("/login")
    public LoginResponse login(@Valid @RequestBody LoginRequest request) {
        return service.login(request);
    }

    /** v1.1.2 — cria a conta e já devolve a sessão (mesmo formato do login). */
    @PostMapping("/register")
    @ResponseStatus(HttpStatus.CREATED)
    public LoginResponse register(@Valid @RequestBody RegisterRequest request) {
        return service.register(request);
    }

    @GetMapping("/me")
    public UserResponse me() {
        return service.me(currentUser.getCurrentUser().id());
    }
}

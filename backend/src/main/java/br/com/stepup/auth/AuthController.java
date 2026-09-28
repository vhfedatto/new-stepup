package br.com.stepup.auth;

import br.com.stepup.auth.dto.LoginRequest;
import br.com.stepup.auth.dto.LoginResponse;
import br.com.stepup.auth.dto.UserResponse;
import br.com.stepup.common.security.CurrentUserProvider;
import jakarta.validation.Valid;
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

    @GetMapping("/me")
    public UserResponse me() {
        return service.me(currentUser.getCurrentUser().id());
    }
}

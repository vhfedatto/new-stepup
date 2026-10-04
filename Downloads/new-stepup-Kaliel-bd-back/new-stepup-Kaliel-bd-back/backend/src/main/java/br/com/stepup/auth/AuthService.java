package br.com.stepup.auth;

import br.com.stepup.auth.dto.LoginRequest;
import br.com.stepup.auth.dto.LoginResponse;
import br.com.stepup.auth.dto.UserResponse;
import br.com.stepup.common.exception.UnauthorizedException;
import br.com.stepup.common.security.TokenService;
import br.com.stepup.user.User;
import br.com.stepup.user.UserRepository;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@Transactional(readOnly = true)
public class AuthService {

    /** Mesma mensagem para email inexistente, senha errada ou conta desativada: não revela qual foi. */
    static final String INVALID_CREDENTIALS = "E-mail ou senha inválidos";

    private final UserRepository users;
    private final PasswordEncoder passwordEncoder;
    private final TokenService tokenService;

    public AuthService(UserRepository users, PasswordEncoder passwordEncoder, TokenService tokenService) {
        this.users = users;
        this.passwordEncoder = passwordEncoder;
        this.tokenService = tokenService;
    }

    public LoginResponse login(LoginRequest req) {
        User user = users.findByEmail(User.normalizeEmail(req.email()))
                .filter(User::isActive)
                .filter(u -> passwordEncoder.matches(req.password(), u.getPasswordHash()))
                .orElseThrow(() -> new UnauthorizedException(INVALID_CREDENTIALS));
        TokenService.IssuedToken token = tokenService.issue(user);
        return new LoginResponse(token.value(), "Bearer", token.expiresAt(), UserResponse.from(user));
    }

    public UserResponse me(Long userId) {
        return users.findById(userId)
                .map(UserResponse::from)
                .orElseThrow(() -> new UnauthorizedException("Usuário não encontrado"));
    }
}

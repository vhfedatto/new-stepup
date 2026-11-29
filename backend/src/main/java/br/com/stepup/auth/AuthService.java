package br.com.stepup.auth;

import br.com.stepup.auth.dto.LoginRequest;
import br.com.stepup.auth.dto.LoginResponse;
import br.com.stepup.auth.dto.RegisterRequest;
import br.com.stepup.auth.dto.UserResponse;
import br.com.stepup.common.exception.FieldConflictException;
import br.com.stepup.common.exception.FieldValidationException;
import br.com.stepup.profile.StudentProfile;
import br.com.stepup.profile.StudentProfileRepository;
import br.com.stepup.user.Role;
import br.com.stepup.user.Usernames;
import org.springframework.dao.DataIntegrityViolationException;
import br.com.stepup.common.exception.UnauthorizedException;
import br.com.stepup.common.security.TokenService;
import br.com.stepup.user.User;
import br.com.stepup.user.UserRepository;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.nio.charset.StandardCharsets;
import java.util.Map;

@Service
@Transactional(readOnly = true)
public class AuthService {

    /** Mesma mensagem para email inexistente, senha errada ou conta desativada: não revela qual foi. */
    static final String INVALID_CREDENTIALS = "E-mail ou senha inválidos";

    private final UserRepository users;
    private final PasswordEncoder passwordEncoder;
    private final TokenService tokenService;
    private final StudentProfileRepository studentProfiles;

    public AuthService(UserRepository users, PasswordEncoder passwordEncoder, TokenService tokenService,
                       StudentProfileRepository studentProfiles) {
        this.users = users;
        this.passwordEncoder = passwordEncoder;
        this.tokenService = tokenService;
        this.studentProfiles = studentProfiles;
    }

    /**
     * v1.1.2 — cadastro público. Cria o User (BCrypt, mesmo encoder do login) com o papel escolhido entre os
     * permitidos (STUDENT/PERSONAL) e, para aluno, a ficha vazia (nada é exigido agora). Devolve a sessão.
     * E-mail e username únicos: checagem prévia com mensagem por campo + UNIQUE do banco para envios simultâneos.
     */
    @Transactional
    public LoginResponse register(RegisterRequest req) {
        if (!req.password().equals(req.passwordConfirmation())) {
            throw new FieldValidationException(Map.of("passwordConfirmation", "As senhas não coincidem"));
        }
        // BCrypt considera só 72 BYTES: com acentos/emoji, 72 caracteres podem passar disso.
        if (req.password().getBytes(StandardCharsets.UTF_8).length > 72) {
            throw new FieldValidationException(Map.of("password", "Senha longa demais: use até 72 caracteres simples"));
        }
        String email = User.normalizeEmail(req.email());
        if (users.existsByEmail(email)) {
            throw new FieldConflictException("email", "Já existe uma conta com este e-mail.");
        }
        String username = Usernames.normalize(req.username());
        if (!Usernames.isValid(username)) {
            throw new FieldValidationException(Map.of("username",
                    "Use 3 a 30 letras minúsculas, números, ponto ou sublinhado (nomes reservados não são aceitos)."));
        }
        if (users.existsByUsername(username)) {
            throw new FieldConflictException("username", "O username @" + username + " já está em uso.");
        }
        Role role = req.accountType().toRole();
        User user;
        try {
            user = users.saveAndFlush(new User(req.name().trim(), email, username, passwordEncoder.encode(req.password()), role));
        } catch (DataIntegrityViolationException e) {
            // Dois envios simultâneos: o segundo bate na UNIQUE do banco (a sessão JPA não é mais usada aqui).
            throw new FieldConflictException("email", "E-mail ou username acabou de ser usado por outra conta. Tente entrar ou escolha outro.");
        }
        if (role == Role.STUDENT) studentProfiles.save(new StudentProfile(user.getId()));
        TokenService.IssuedToken token = tokenService.issue(user);
        return new LoginResponse(token.value(), "Bearer", token.expiresAt(), UserResponse.from(user));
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

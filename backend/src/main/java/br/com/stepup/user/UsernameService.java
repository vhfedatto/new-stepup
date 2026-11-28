package br.com.stepup.user;

import br.com.stepup.common.exception.ConflictException;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.http.HttpStatus;

/** Escolha e geração de @username únicos (a unicidade final é garantida pela UNIQUE do banco). */
@Service
public class UsernameService {

    private final UserRepository users;

    public UsernameService(UserRepository users) {
        this.users = users;
    }

    /** Username escolhido: normaliza, valida formato/reservados e confere disponibilidade. */
    public String requireAvailable(String raw) {
        String username = Usernames.normalize(raw);
        if (!Usernames.isValid(username)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                    "Username inválido: use 3 a 30 letras minúsculas, números, ponto ou sublinhado (nomes reservados não são aceitos).");
        }
        if (users.existsByUsername(username)) {
            throw new ConflictException("O username @" + username + " já está em uso.");
        }
        return username;
    }

    /** Sem escolha explícita: base do nome + menor sufixo numérico livre (ana.martins, ana.martins2...). */
    public String generateFromName(String name) {
        String base = Usernames.baseFromName(name);
        if (!users.existsByUsername(base)) return base;
        for (int i = 2; i < 10_000; i++) {
            String candidate = (base.length() > 25 ? base.substring(0, 25) : base) + i;
            if (!users.existsByUsername(candidate)) return candidate;
        }
        throw new IllegalStateException("Não foi possível gerar um username livre para " + base);
    }
}

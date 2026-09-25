package br.com.stepup.common.security;

import br.com.stepup.common.exception.UnauthorizedException;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.context.annotation.Profile;
import org.springframework.stereotype.Component;

/**
 * TEMPORÁRIO — só no profile "dev".
 * Lê o id do personal do header X-Personal-Id para o CRUD de alunos poder ser
 * desenvolvido e testado sem esperar a autenticação ficar pronta.
 * NÃO usar em produção/apresentação final.
 */
@Component
@Profile("dev")
public class DevHeaderCurrentPersonalProvider implements CurrentPersonalProvider {

    public static final String HEADER = "X-Personal-Id";

    private final HttpServletRequest request; // Spring injeta um proxy por requisição

    public DevHeaderCurrentPersonalProvider(HttpServletRequest request) {
        this.request = request;
    }

    @Override
    public Long getCurrentPersonalId() {
        String value = request.getHeader(HEADER);
        if (value == null || value.isBlank()) {
            throw new UnauthorizedException("Header " + HEADER + " ausente (modo dev)");
        }
        try {
            return Long.valueOf(value.trim());
        } catch (NumberFormatException e) {
            throw new UnauthorizedException("Header " + HEADER + " inválido");
        }
    }
}

package br.com.stepup.common.security;

import br.com.stepup.common.exception.UnauthorizedException;
import br.com.stepup.user.Role;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Component;

@Component
public class SecurityCurrentUser implements CurrentPersonalProvider, CurrentUserProvider, CurrentNutritionistProvider {

    @Override
    public AuthenticatedUser getCurrentUser() {
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        if (auth == null || !(auth.getPrincipal() instanceof AuthenticatedUser user)) {
            throw new UnauthorizedException("Usuário não autenticado");
        }
        return user;
    }

    @Override
    public Long getCurrentPersonalId() {
        AuthenticatedUser user = getCurrentUser();
        // As rotas já são restritas por papel no SecurityConfig; isto é a segunda barreira.
        if (user.role() != Role.PERSONAL) {
            throw new AccessDeniedException("Acesso restrito a personal trainers");
        }
        return user.id();
    }

    @Override
    public Long getCurrentNutritionistId() {
        AuthenticatedUser user = getCurrentUser();
        if (user.role() != Role.NUTRITIONIST) {
            throw new AccessDeniedException("Acesso restrito a nutricionistas");
        }
        return user.id();
    }
}

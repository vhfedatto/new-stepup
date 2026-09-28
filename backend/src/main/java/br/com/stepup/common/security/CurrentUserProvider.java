package br.com.stepup.common.security;

/** Usuário autenticado (qualquer papel), lido do SecurityContext. */
public interface CurrentUserProvider {

    /** @throws br.com.stepup.common.exception.UnauthorizedException se não houver usuário autenticado */
    AuthenticatedUser getCurrentUser();
}

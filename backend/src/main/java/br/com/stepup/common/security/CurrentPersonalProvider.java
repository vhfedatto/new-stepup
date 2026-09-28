package br.com.stepup.common.security;

/**
 * Descobre qual Personal Trainer está fazendo a requisição.
 * Implementação: {@link SecurityCurrentUser}, que lê o usuário autenticado pelo JWT.
 * O id NUNCA vem do corpo, da URL ou de header enviado pelo cliente.
 */
public interface CurrentPersonalProvider {

    /** @throws org.springframework.security.access.AccessDeniedException se o usuário autenticado não for PERSONAL */
    Long getCurrentPersonalId();
}

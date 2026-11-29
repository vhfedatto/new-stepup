package br.com.stepup.common.security;

/**
 * v0.1.1 — nutricionista que faz a requisição, lido do JWT (nunca do corpo, da URL ou de header do cliente).
 * Implementação: {@link SecurityCurrentUser}.
 */
public interface CurrentNutritionistProvider {

    /** @throws org.springframework.security.access.AccessDeniedException se o usuário autenticado não for NUTRITIONIST */
    Long getCurrentNutritionistId();
}

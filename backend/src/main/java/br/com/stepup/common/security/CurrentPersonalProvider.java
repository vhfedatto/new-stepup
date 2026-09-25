package br.com.stepup.common.security;

/**
 * Descobre qual Personal Trainer está fazendo a requisição.
 *
 * Contrato combinado com o Back A (autenticação): quando o login/JWT estiver pronto,
 * ele cria uma implementação que lê o usuário autenticado do SecurityContext
 * e remove/desliga a DevHeaderCurrentPersonalProvider.
 */
public interface CurrentPersonalProvider {

    /** @throws br.com.stepup.common.exception.UnauthorizedException se não houver personal autenticado */
    Long getCurrentPersonalId();
}

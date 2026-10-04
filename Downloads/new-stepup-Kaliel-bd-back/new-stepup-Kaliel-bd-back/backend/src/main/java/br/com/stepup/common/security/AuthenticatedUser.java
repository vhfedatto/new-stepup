package br.com.stepup.common.security;

import br.com.stepup.user.Role;

/** Principal do SecurityContext: montado depois que o JWT é validado e o usuário conferido no banco. */
public record AuthenticatedUser(Long id, Role role) {
}

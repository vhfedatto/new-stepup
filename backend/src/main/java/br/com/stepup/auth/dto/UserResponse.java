package br.com.stepup.auth.dto;

import br.com.stepup.user.Role;
import br.com.stepup.user.User;

/** Dados do usuário logado. Nunca inclui o hash da senha. */
public record UserResponse(Long id, String name, String email, String username, Role role) {

    public static UserResponse from(User u) {
        return new UserResponse(u.getId(), u.getName(), u.getEmail(), u.getUsername(), u.getRole());
    }
}

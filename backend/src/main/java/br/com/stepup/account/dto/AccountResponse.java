package br.com.stepup.account.dto;

import br.com.stepup.user.Role;
import br.com.stepup.user.User;

import java.time.Instant;

/**
 * v1.1.1 — "Meu perfil" (qualquer papel). Só dados reais da conta; summary existe apenas para o personal
 * (contagens das mesmas regras das listas) e é null para o aluno.
 */
public record AccountResponse(
        Long id,
        String name,
        String email,
        String username,
        Role role,
        Instant createdAt,
        PersonalSummary summary
) {
    public record PersonalSummary(long activeStudents, long activeWorkouts) {
    }

    public static AccountResponse from(User u, PersonalSummary summary) {
        return new AccountResponse(u.getId(), u.getName(), u.getEmail(), u.getUsername(), u.getRole(), u.getCreatedAt(), summary);
    }
}

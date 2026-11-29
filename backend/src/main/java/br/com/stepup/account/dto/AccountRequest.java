package br.com.stepup.account.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

/**
 * PUT /account: o próprio usuário altera nome e @username. E-mail (login) e papel não passam por aqui.
 * O username segue as regras de sempre (formato, reservados, unicidade); manter o atual é sempre aceito.
 */
public record AccountRequest(
        @NotBlank(message = "Nome é obrigatório")
        @Size(max = 120, message = "Nome deve ter no máximo 120 caracteres")
        String name,

        @NotBlank(message = "Username é obrigatório")
        @Size(max = 31, message = "Username deve ter no máximo 30 caracteres")
        String username
) {
}

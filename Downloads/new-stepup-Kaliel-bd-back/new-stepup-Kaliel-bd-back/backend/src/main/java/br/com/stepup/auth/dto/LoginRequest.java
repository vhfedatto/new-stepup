package br.com.stepup.auth.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

/** Corpo de POST /auth/login. */
public record LoginRequest(

        @NotBlank(message = "Email é obrigatório")
        @Size(max = 160, message = "Email deve ter no máximo 160 caracteres")
        String email,

        @NotBlank(message = "Senha é obrigatória")
        @Size(max = 72, message = "Senha deve ter no máximo 72 caracteres")
        String password
) {
}

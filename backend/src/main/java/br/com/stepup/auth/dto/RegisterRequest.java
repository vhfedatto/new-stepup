package br.com.stepup.auth.dto;

import br.com.stepup.user.Role;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

/**
 * v1.1.2 — POST /auth/register (cadastro público). O tipo de conta é um enum PRÓPRIO, com só os papéis que
 * podem se autocadastrar: qualquer outro valor (ADMIN, NUTRITIONIST, ...) não é desserializado (400).
 * Um campo "role" enviado no corpo é ignorado. A senha nunca é registrada em log nem devolvida.
 */
public record RegisterRequest(
        @NotBlank(message = "Informe seu nome")
        @Size(min = 2, max = 120, message = "Nome deve ter entre 2 e 120 caracteres")
        String name,

        @NotBlank(message = "Informe seu e-mail")
        @Email(message = "E-mail inválido")
        @Size(max = 160, message = "E-mail deve ter no máximo 160 caracteres")
        String email,

        @NotBlank(message = "Escolha um username")
        @Size(max = 31, message = "Username deve ter no máximo 30 caracteres")
        String username,

        @NotBlank(message = "Crie uma senha")
        @Size(min = 8, max = 72, message = "Senha deve ter entre 8 e 72 caracteres")
        @Pattern(regexp = "^(?=.*\\p{L})(?=.*\\d).*$", message = "Senha deve ter letras e números")
        String password,

        @NotBlank(message = "Confirme a senha")
        String passwordConfirmation,

        @NotNull(message = "Escolha o tipo de conta")
        AccountType accountType
) {
    /** Espaços acidentais nas pontas não invalidam o cadastro (a validação roda sobre o valor aparado). */
    public RegisterRequest {
        name = name == null ? null : name.strip();
        email = email == null ? null : email.strip();
        username = username == null ? null : username.strip();
    }

    /** Papéis com autocadastro. NUTRITIONIST entra no ciclo da v1.2.0; não existe ADMIN autocadastrável. */
    public enum AccountType {
        STUDENT, PERSONAL;

        public Role toRole() {
            return this == STUDENT ? Role.STUDENT : Role.PERSONAL;
        }
    }

    /** Nunca expor a senha em toString (ex.: log acidental do objeto). */
    @Override
    public String toString() {
        return "RegisterRequest[name=" + name + ", email=" + email + ", username=" + username + ", accountType=" + accountType + "]";
    }
}

package br.com.stepup.student.dto;

import jakarta.validation.constraints.*;
import jakarta.validation.groups.Default;

import java.time.LocalDate;

/**
 * Corpo de POST /students e PUT /students/{id}.
 * password: obrigatória no POST (grupo OnCreate); no PUT, se vier preenchida, redefine a senha do aluno.
 */
public record StudentRequest(

        @NotBlank(message = "Nome é obrigatório")
        @Size(max = 120, message = "Nome deve ter no máximo 120 caracteres")
        String name,

        @NotBlank(message = "Email é obrigatório")
        @Email(message = "Email inválido")
        @Size(max = 160, message = "Email deve ter no máximo 160 caracteres")
        String email,

        @NotBlank(groups = OnCreate.class, message = "Senha inicial é obrigatória")
        @Size(min = 8, max = 72, message = "Senha deve ter entre 8 e 72 caracteres")
        String password,

        @Size(max = 20, message = "Telefone deve ter no máximo 20 caracteres")
        @Pattern(regexp = "^[0-9()+\\-\\s]*$", message = "Telefone contém caracteres inválidos")
        String phone,

        @Past(message = "Data de nascimento deve estar no passado")
        LocalDate birthDate,

        @Size(max = 500, message = "Observações devem ter no máximo 500 caracteres")
        String notes
) {
    /** Validações do POST: as padrão + senha obrigatória. */
    public interface OnCreate extends Default {
    }
}

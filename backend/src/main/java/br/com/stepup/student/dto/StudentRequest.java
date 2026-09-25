package br.com.stepup.student.dto;

import jakarta.validation.constraints.*;

import java.time.LocalDate;

/** Corpo de POST /students e PUT /students/{id}. */
public record StudentRequest(

        @NotBlank(message = "Nome é obrigatório")
        @Size(max = 120, message = "Nome deve ter no máximo 120 caracteres")
        String name,

        @NotBlank(message = "Email é obrigatório")
        @Email(message = "Email inválido")
        @Size(max = 160, message = "Email deve ter no máximo 160 caracteres")
        String email,

        @Size(max = 20, message = "Telefone deve ter no máximo 20 caracteres")
        @Pattern(regexp = "^[0-9()+\\-\\s]*$", message = "Telefone contém caracteres inválidos")
        String phone,

        @Past(message = "Data de nascimento deve estar no passado")
        LocalDate birthDate,

        @Size(max = 500, message = "Observações devem ter no máximo 500 caracteres")
        String notes
) {
}

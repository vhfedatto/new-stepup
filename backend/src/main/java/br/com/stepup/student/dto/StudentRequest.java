package br.com.stepup.student.dto;

import jakarta.validation.constraints.*;
import jakarta.validation.groups.Default;

import br.com.stepup.profile.TrainingGoal;
import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Digits;

import java.math.BigDecimal;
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
        String notes,

        /** v0.1.8 — @username do aluno (só no cadastro; opcional: sem ele, é gerado a partir do nome). */
        @Size(max = 31, message = "Username deve ter no máximo 30 caracteres")
        String username,

        /** v0.1.8 — ficha inicial opcional (só no cadastro). Nada é obrigatório para usar o app. */
        TrainingGoal goal,

        @DecimalMin(value = "20", message = "Peso deve ser no mínimo 20 kg")
        @DecimalMax(value = "400", message = "Peso deve ser no máximo 400 kg")
        @Digits(integer = 3, fraction = 2, message = "Peso aceita até 2 casas decimais")
        BigDecimal weightKg,

        @DecimalMin(value = "50", message = "Altura deve ser no mínimo 50 cm")
        @DecimalMax(value = "260", message = "Altura deve ser no máximo 260 cm")
        @Digits(integer = 3, fraction = 1, message = "Altura aceita 1 casa decimal")
        BigDecimal heightCm
) {
    /** Validações do POST: as padrão + senha obrigatória. */
    public interface OnCreate extends Default {
    }
}

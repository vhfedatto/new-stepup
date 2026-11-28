package br.com.stepup.profile.dto;

import br.com.stepup.profile.TrainingGoal;
import jakarta.validation.constraints.Past;

import java.time.LocalDate;

/** PUT da ficha. Tudo opcional (null limpa o campo). */
public record ProfileRequest(
        @Past(message = "Data de nascimento deve estar no passado")
        LocalDate birthDate,
        TrainingGoal goal
) {
}

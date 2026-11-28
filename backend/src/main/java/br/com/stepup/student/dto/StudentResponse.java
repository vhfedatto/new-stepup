package br.com.stepup.student.dto;

import br.com.stepup.student.LinkOrigin;
import br.com.stepup.student.Student;

import java.time.Instant;
import java.time.LocalDate;

/** O que a API devolve. Nunca expomos a entidade diretamente. */
public record StudentResponse(
        Long id,
        String name,
        String email,
        String phone,
        LocalDate birthDate,
        String notes,
        Instant createdAt,
        Instant updatedAt,
        String username,
        LinkOrigin origin,
        boolean canViewMeasurements,
        boolean canEditMeasurements
) {
    public static StudentResponse from(Student s) {
        return new StudentResponse(
                s.getId(), s.getUser().getName(), s.getUser().getEmail(), s.getPhone(),
                s.getBirthDate(), s.getNotes(), s.getCreatedAt(), s.getUpdatedAt(),
                s.getUser().getUsername(), s.getOrigin(), s.canViewMeasurements(), s.canEditMeasurements()
        );
    }
}

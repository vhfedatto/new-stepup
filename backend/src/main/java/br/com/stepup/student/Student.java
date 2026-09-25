package br.com.stepup.student;

import jakarta.persistence.*;

import java.time.Instant;
import java.time.LocalDate;

@Entity
@Table(
        name = "students",
        uniqueConstraints = @UniqueConstraint(
                name = "uk_students_personal_email",
                columnNames = {"personal_id", "email"}
        )
)
public class Student {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    /** Personal Trainer dono deste aluno (FK para users.id). Nunca muda depois de criado. */
    @Column(name = "personal_id", nullable = false, updatable = false)
    private Long personalId;

    @Column(nullable = false, length = 120)
    private String name;

    @Column(nullable = false, length = 160)
    private String email;

    @Column(length = 20)
    private String phone;

    @Column(name = "birth_date")
    private LocalDate birthDate;

    @Column(length = 500)
    private String notes;

    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    /** Exigido pelo JPA. */
    protected Student() {
    }

    public Student(Long personalId, String name, String email, String phone, LocalDate birthDate, String notes) {
        this.personalId = personalId;
        this.name = name;
        this.email = email;
        this.phone = phone;
        this.birthDate = birthDate;
        this.notes = notes;
    }

    /** Atualiza apenas os campos que o personal pode editar. id, personalId e createdAt ficam protegidos. */
    public void update(String name, String email, String phone, LocalDate birthDate, String notes) {
        this.name = name;
        this.email = email;
        this.phone = phone;
        this.birthDate = birthDate;
        this.notes = notes;
    }

    @PrePersist
    void onCreate() {
        Instant now = Instant.now();
        this.createdAt = now;
        this.updatedAt = now;
    }

    @PreUpdate
    void onUpdate() {
        this.updatedAt = Instant.now();
    }

    public Long getId() { return id; }
    public Long getPersonalId() { return personalId; }
    public String getName() { return name; }
    public String getEmail() { return email; }
    public String getPhone() { return phone; }
    public LocalDate getBirthDate() { return birthDate; }
    public String getNotes() { return notes; }
    public Instant getCreatedAt() { return createdAt; }
    public Instant getUpdatedAt() { return updatedAt; }
}

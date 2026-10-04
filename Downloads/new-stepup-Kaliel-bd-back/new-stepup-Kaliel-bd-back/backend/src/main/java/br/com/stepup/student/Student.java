package br.com.stepup.student;

import br.com.stepup.user.User;
import jakarta.persistence.*;

import java.time.Instant;
import java.time.LocalDate;

/**
 * Vínculo aluno ↔ personal + perfil. Nome, email e senha ficam no {@link User} (papel STUDENT),
 * que é quem faz login. Excluir = desativar (ver StudentService#delete).
 */
@Entity
@Table(name = "students")
public class Student {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @OneToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "user_id", nullable = false, updatable = false, unique = true)
    private User user;

    /** Personal Trainer dono deste aluno (FK para users.id). Nunca muda depois de criado. */
    @Column(name = "personal_id", nullable = false, updatable = false)
    private Long personalId;

    @Column(length = 20)
    private String phone;

    @Column(name = "birth_date")
    private LocalDate birthDate;

    @Column(length = 500)
    private String notes;

    @Column(nullable = false)
    private boolean active = true;

    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    /** Exigido pelo JPA. */
    protected Student() {
    }

    public Student(User user, Long personalId, String phone, LocalDate birthDate, String notes) {
        this.user = user;
        this.personalId = personalId;
        this.phone = phone;
        this.birthDate = birthDate;
        this.notes = notes;
    }

    /** Atualiza apenas o perfil. id, user, personalId e createdAt ficam protegidos. */
    public void update(String phone, LocalDate birthDate, String notes) {
        this.phone = phone;
        this.birthDate = birthDate;
        this.notes = notes;
    }

    /** Desativa aluno e login. Treinos e conclusões continuam no banco como histórico. */
    public void deactivate() {
        this.active = false;
        this.user.deactivate();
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
    public User getUser() { return user; }
    public Long getPersonalId() { return personalId; }
    public String getPhone() { return phone; }
    public LocalDate getBirthDate() { return birthDate; }
    public String getNotes() { return notes; }
    public boolean isActive() { return active; }
    public Instant getCreatedAt() { return createdAt; }
    public Instant getUpdatedAt() { return updatedAt; }
}

package br.com.stepup.user;

import jakarta.persistence.*;

import java.time.Instant;
import java.util.Locale;

/**
 * Conta de acesso (personal ou aluno). Nunca é apagada fisicamente pela API:
 * desativar impede o login e invalida os tokens já emitidos (ver SecurityConfig).
 */
@Entity
@Table(name = "users")
public class User {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false, length = 120)
    private String name;

    /** Sempre em minúsculas (CHECK ck_users_email_lowercase). Use {@link #normalizeEmail}. */
    @Column(nullable = false, length = 160, unique = true)
    private String email;

    /** @username público e único (V8). Sempre normalizado; ver {@link Usernames}. */
    @Column(nullable = false, length = 30, unique = true)
    private String username;

    @Column(name = "password_hash", nullable = false)
    private String passwordHash;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20, updatable = false)
    private Role role;

    @Column(nullable = false)
    private boolean active = true;

    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    /** Exigido pelo JPA. */
    protected User() {
    }

    /** Username derivado do e-mail + sufixo aleatório (contas criadas sem escolha explícita, ex.: testes). */
    public User(String name, String email, String passwordHash, Role role) {
        this(name, email, Usernames.fallbackFor(email), passwordHash, role);
    }

    public User(String name, String email, String username, String passwordHash, Role role) {
        this.name = name;
        this.email = normalizeEmail(email);
        this.username = Usernames.normalize(username);
        this.passwordHash = passwordHash;
        this.role = role;
    }

    public void updateProfile(String name, String email) {
        this.name = name;
        this.email = normalizeEmail(email);
    }

    /** v1.1.1 — "Meu perfil": o próprio usuário troca nome e @username (já validado pelo UsernameService). */
    public void updateAccount(String name, String username) {
        this.name = name;
        this.username = Usernames.normalize(username);
    }

    public void changePassword(String passwordHash) {
        this.passwordHash = passwordHash;
    }

    public void deactivate() {
        this.active = false;
    }

    @PrePersist
    void onCreate() {
        this.createdAt = Instant.now();
    }

    public static String normalizeEmail(String email) {
        return email.trim().toLowerCase(Locale.ROOT);
    }

    public Long getId() { return id; }
    public String getName() { return name; }
    public String getEmail() { return email; }
    public String getUsername() { return username; }
    public String getPasswordHash() { return passwordHash; }
    public Role getRole() { return role; }
    public boolean isActive() { return active; }
    public Instant getCreatedAt() { return createdAt; }
}

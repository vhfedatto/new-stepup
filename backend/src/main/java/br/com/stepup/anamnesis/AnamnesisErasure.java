package br.com.stepup.anamnesis;

import jakarta.persistence.*;

import java.time.Instant;

/** Registro de que um pedido de exclusão do titular foi atendido (V12). Não guarda nenhuma resposta. */
@Entity
@Table(name = "anamnesis_erasures")
public class AnamnesisErasure {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "user_id", nullable = false, updatable = false)
    private Long userId;

    @Column(name = "erased_at", nullable = false, updatable = false)
    private Instant erasedAt;

    @Column(name = "revisions_erased", nullable = false, updatable = false)
    private int revisionsErased;

    /** Exigido pelo JPA. */
    protected AnamnesisErasure() {
    }

    AnamnesisErasure(Long userId, Instant erasedAt, int revisionsErased) {
        this.userId = userId;
        this.erasedAt = erasedAt;
        this.revisionsErased = revisionsErased;
    }

    public Long getId() { return id; }
    public Long getUserId() { return userId; }
    public Instant getErasedAt() { return erasedAt; }
    public int getRevisionsErased() { return revisionsErased; }
}

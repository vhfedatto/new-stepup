package br.com.stepup.link;

import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.Instant;
import java.util.List;
import java.util.Optional;

/**
 * Toda consulta é escopada pela FINALIDADE (kind): o fluxo de treino nunca enxerga nem responde uma
 * solicitação de nutrição, e vice-versa (v0.1.1). "personalId" = profissional que solicitou.
 */
public interface LinkRequestRepository extends JpaRepository<LinkRequest, Long> {

    boolean existsByKindAndPersonalIdAndStudentUserIdAndStatus(LinkKind kind, Long professionalId, Long studentUserId, LinkRequestStatus status);

    /** Enviadas pelo profissional: pendentes + respondidas recentes (para ele ver o desfecho). */
    @Query("""
            SELECT r FROM LinkRequest r WHERE r.kind = :kind AND r.personalId = :professionalId
            AND (r.status = br.com.stepup.link.LinkRequestStatus.PENDING OR r.respondedAt >= :since)
            ORDER BY r.createdAt DESC
            """)
    List<LinkRequest> findRecentSent(@Param("kind") LinkKind kind, @Param("professionalId") Long professionalId, @Param("since") Instant since);

    List<LinkRequest> findAllByKindAndStudentUserIdAndStatusOrderByCreatedAtDesc(LinkKind kind, Long studentUserId, LinkRequestStatus status);

    /** Resposta/cancelamento travam a solicitação: aceitar e cancelar ao mesmo tempo não produzem dois desfechos. */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT r FROM LinkRequest r WHERE r.id = :id AND r.kind = :kind AND r.studentUserId = :studentUserId")
    Optional<LinkRequest> lockForStudent(@Param("kind") LinkKind kind, @Param("id") Long id, @Param("studentUserId") Long studentUserId);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT r FROM LinkRequest r WHERE r.id = :id AND r.kind = :kind AND r.personalId = :professionalId")
    Optional<LinkRequest> lockForProfessional(@Param("kind") LinkKind kind, @Param("id") Long id, @Param("professionalId") Long professionalId);
}

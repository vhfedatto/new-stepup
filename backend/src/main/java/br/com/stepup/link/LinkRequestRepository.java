package br.com.stepup.link;

import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.Instant;
import java.util.List;
import java.util.Optional;

public interface LinkRequestRepository extends JpaRepository<LinkRequest, Long> {

    boolean existsByPersonalIdAndStudentUserIdAndStatus(Long personalId, Long studentUserId, LinkRequestStatus status);

    /** Enviadas pelo personal: pendentes + respondidas recentes (para ele ver o desfecho). */
    @Query("""
            SELECT r FROM LinkRequest r WHERE r.personalId = :personalId
            AND (r.status = br.com.stepup.link.LinkRequestStatus.PENDING OR r.respondedAt >= :since)
            ORDER BY r.createdAt DESC
            """)
    List<LinkRequest> findRecentForPersonal(@Param("personalId") Long personalId, @Param("since") Instant since);

    List<LinkRequest> findAllByStudentUserIdAndStatusOrderByCreatedAtDesc(Long studentUserId, LinkRequestStatus status);

    /** Resposta/cancelamento travam a solicitação: aceitar e cancelar ao mesmo tempo não produzem dois desfechos. */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT r FROM LinkRequest r WHERE r.id = :id AND r.studentUserId = :studentUserId")
    Optional<LinkRequest> lockForStudent(@Param("id") Long id, @Param("studentUserId") Long studentUserId);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT r FROM LinkRequest r WHERE r.id = :id AND r.personalId = :personalId")
    Optional<LinkRequest> lockForPersonal(@Param("id") Long id, @Param("personalId") Long personalId);
}

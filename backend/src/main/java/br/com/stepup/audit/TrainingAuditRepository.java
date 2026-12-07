package br.com.stepup.audit;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;

public interface TrainingAuditRepository extends JpaRepository<TrainingAuditEvent, Long> {

    List<TrainingAuditEvent> findAllBySubjectUserIdOrderByOccurredAtAscIdAsc(Long subjectUserId);

    List<TrainingAuditEvent> findAllBySubjectUserIdAndActionOrderByOccurredAtAsc(Long subjectUserId, AuditAction action);
}

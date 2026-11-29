package br.com.stepup.profile;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Collection;
import java.util.List;

public interface BodyMeasurementRevisionRepository extends JpaRepository<BodyMeasurementRevision, Long> {

    List<BodyMeasurementRevision> findAllByMeasurementIdInOrderByRevisedAtAscIdAsc(Collection<Long> measurementIds);

    List<BodyMeasurementRevision> findAllByMeasurementIdOrderByRevisedAtAscIdAsc(Long measurementId);
}

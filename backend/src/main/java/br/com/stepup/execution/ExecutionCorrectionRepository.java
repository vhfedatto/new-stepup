package br.com.stepup.execution;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Collection;
import java.util.List;

public interface ExecutionCorrectionRepository extends JpaRepository<ExecutionCorrection, Long> {

    List<ExecutionCorrection> findAllByExecutionIdOrderByCorrectedAtAscIdAsc(Long executionId);

    List<ExecutionCorrection> findAllByExecutionIdInOrderByCorrectedAtAscIdAsc(Collection<Long> executionIds);
}

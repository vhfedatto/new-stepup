package br.com.stepup.anamnesis;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;
import java.util.Optional;

public interface AnamnesisRevisionRepository extends JpaRepository<AnamnesisRevision, Long> {

    List<AnamnesisRevision> findAllByAnamnesisIdOrderByRevisionNumberAsc(Long anamnesisId);

    Optional<AnamnesisRevision> findByAnamnesisIdAndRevisionNumber(Long anamnesisId, int revisionNumber);

    /** Só na exclusão a pedido do titular. */
    @Modifying(flushAutomatically = true, clearAutomatically = true)
    @Query("DELETE FROM AnamnesisRevision r WHERE r.anamnesisId = :anamnesisId")
    int deleteAllOfAnamnesis(@Param("anamnesisId") Long anamnesisId);
}

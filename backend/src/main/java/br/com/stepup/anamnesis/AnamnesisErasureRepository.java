package br.com.stepup.anamnesis;

import org.springframework.data.jpa.repository.JpaRepository;

public interface AnamnesisErasureRepository extends JpaRepository<AnamnesisErasure, Long> {

    long countByUserId(Long userId);
}

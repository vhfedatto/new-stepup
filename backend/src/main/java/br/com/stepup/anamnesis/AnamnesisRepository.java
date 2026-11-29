package br.com.stepup.anamnesis;

import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.Collection;
import java.util.List;
import java.util.Optional;

public interface AnamnesisRepository extends JpaRepository<Anamnesis, Long> {

    Optional<Anamnesis> findByUserId(Long userId);

    /** Status de vários titulares de uma vez (listas de alunos do profissional). */
    List<Anamnesis> findAllByUserIdIn(Collection<Long> userIds);

    /** Toda escrita trava a linha do titular: dois aparelhos salvando não se sobrescrevem às cegas. */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT a FROM Anamnesis a WHERE a.userId = :userId")
    Optional<Anamnesis> lockOfUser(@Param("userId") Long userId);

    /** Iniciar é idempotente: dois "Começar" simultâneos criam uma linha só. @return 1 criou, 0 já existia. */
    @Modifying
    @Query(value = """
            INSERT INTO anamneses (user_id, status, schema_version)
            VALUES (:userId, 'IN_PROGRESS', :schemaVersion)
            ON CONFLICT (user_id) DO NOTHING
            """, nativeQuery = true)
    int insertIfAbsent(@Param("userId") Long userId, @Param("schemaVersion") int schemaVersion);

    /** Só na exclusão a pedido do titular (depois das revisões; a FK da revisão vigente é DEFERRABLE). */
    @Modifying(flushAutomatically = true, clearAutomatically = true)
    @Query("DELETE FROM Anamnesis a WHERE a.id = :id")
    int deleteNow(@Param("id") Long id);
}

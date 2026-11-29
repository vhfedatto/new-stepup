package br.com.stepup.user;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Optional;

public interface UserRepository extends JpaRepository<User, Long> {

    /** O e-mail deve chegar já normalizado ({@link User#normalizeEmail}). */
    Optional<User> findByEmail(String email);

    boolean existsByEmail(String email);

    boolean existsByEmailAndIdNot(String email, Long id);

    /** O username deve chegar normalizado ({@link Usernames#normalize}). */
    boolean existsByUsername(String username);

    /** Vinculação (personal ou nutricionista): só contas de ALUNO ativas são encontráveis por @username. */
    Optional<User> findByUsernameAndRoleAndActiveTrue(String username, Role role);
}

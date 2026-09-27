package br.com.stepup.student;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;

public interface StudentRepository extends JpaRepository<Student, Long> {

    List<Student> findAllByPersonalIdOrderByNameAsc(Long personalId);

    /** Busca sempre escopada ao personal: aluno de outro personal "não existe" para quem pergunta. */
    Optional<Student> findByIdAndPersonalId(Long id, Long personalId);

    boolean existsByPersonalIdAndEmail(Long personalId, String email);

    /** Usado no update: existe OUTRO aluno (id diferente) desse personal com esse email? */
    boolean existsByPersonalIdAndEmailAndIdNot(Long personalId, String email, Long id);
}

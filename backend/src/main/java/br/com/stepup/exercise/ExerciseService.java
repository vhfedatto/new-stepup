package br.com.stepup.exercise;

import br.com.stepup.common.exception.NotFoundException;
import br.com.stepup.exercise.dto.ExerciseRequest;
import br.com.stepup.exercise.dto.ExerciseResponse;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;

@Service
@Transactional
public class ExerciseService {

    private final ExerciseRepository repository;

    public ExerciseService(ExerciseRepository repository) {
        this.repository = repository;
    }

    @Transactional(readOnly = true)
    public List<ExerciseResponse> list(Long personalId) {
        return repository.findAllByPersonalIdAndActiveTrueOrderByNameAsc(personalId)
                .stream()
                .map(ExerciseResponse::from)
                .toList();
    }

    @Transactional(readOnly = true)
    public ExerciseResponse findById(Long personalId, Long id) {
        return ExerciseResponse.from(getOwned(personalId, id));
    }

    public ExerciseResponse create(Long personalId, ExerciseRequest req) {
        Exercise exercise = new Exercise(
                personalId,
                req.name().trim(),
                blankToNull(req.muscleGroup()),
                blankToNull(req.description())
        );
        return ExerciseResponse.from(repository.save(exercise));
    }

    public ExerciseResponse update(Long personalId, Long id, ExerciseRequest req) {
        Exercise exercise = getOwned(personalId, id);
        exercise.update(req.name().trim(), blankToNull(req.muscleGroup()), blankToNull(req.description()));
        return ExerciseResponse.from(repository.saveAndFlush(exercise));
    }

    /**
     * Exclusão lógica: some da biblioteca e não entra em treinos novos, mas continua
     * aparecendo nos treinos que já o usam (a FK de workout_exercises impede apagar).
     */
    public void delete(Long personalId, Long id) {
        getOwned(personalId, id).deactivate();
    }

    private Exercise getOwned(Long personalId, Long id) {
        return repository.findByIdAndPersonalIdAndActiveTrue(id, personalId)
                .orElseThrow(() -> new NotFoundException("Exercício", id));
    }

    private static String blankToNull(String value) {
        return (value == null || value.isBlank()) ? null : value.trim();
    }
}

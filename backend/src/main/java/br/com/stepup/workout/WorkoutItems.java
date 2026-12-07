package br.com.stepup.workout;

import br.com.stepup.common.exception.FieldValidationException;
import br.com.stepup.workout.dto.WorkoutExerciseRequest;

import java.math.BigDecimal;
import java.text.Normalizer;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;

/** v0.1.2 — regras dos itens compartilhadas por personal e aluno (carga planejada, comparação de estrutura). */
final class WorkoutItems {

    private WorkoutItems() {
    }

    /** Valida carga + unidade de cada item; devolve as unidades normalizadas, na ordem. */
    static List<LoadUnit> units(List<WorkoutExerciseRequest> items) {
        Map<String, String> errors = new LinkedHashMap<>();
        List<LoadUnit> units = new ArrayList<>();
        for (int i = 0; i < items.size(); i++) {
            WorkoutExerciseRequest item = items.get(i);
            units.add(Loads.planned(item.load(), item.loadUnit(), "exercises[" + i + "].load", errors));
        }
        if (!errors.isEmpty()) throw new FieldValidationException(errors);
        return units;
    }

    /** Mesmos itens, na mesma ordem, com as mesmas séries/repetições/descanso/carga/observação. */
    static boolean sameStructure(Workout workout, List<WorkoutExerciseRequest> requested, List<LoadUnit> units) {
        List<WorkoutExercise> current = workout.getExercises();
        if (current.size() != requested.size()) return false;
        for (int i = 0; i < current.size(); i++) {
            WorkoutExercise have = current.get(i);
            WorkoutExerciseRequest want = requested.get(i);
            if (!have.getExercise().getId().equals(want.exerciseId())
                    || have.getSets() != want.sets()
                    || have.getRepetitions() != want.repetitions()
                    || !Objects.equals(have.getRestSeconds(), want.restSeconds())
                    || !sameDecimal(have.getLoadValue(), want.load())
                    || have.getLoadUnit() != units.get(i)
                    || !Objects.equals(have.getNotes(), blankToNull(want.notes()))) {
                return false;
            }
        }
        return true;
    }

    private static boolean sameDecimal(BigDecimal a, BigDecimal b) {
        return a == null ? b == null : b != null && a.compareTo(b) == 0;
    }

    static String blankToNull(String value) {
        return value == null || value.isBlank() ? null : value.trim();
    }

    /** "Leg press 45°" → "leg-press-45" (mesma regra do front: src/services/exerciseCatalog.ts). */
    static String slugify(String text) {
        String plain = Normalizer.normalize(text, Normalizer.Form.NFD).replaceAll("\\p{M}", "").toLowerCase();
        return plain.replaceAll("[^a-z0-9]+", "-").replaceAll("^-|-$", "");
    }
}

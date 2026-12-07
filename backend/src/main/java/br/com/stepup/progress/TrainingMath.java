package br.com.stepup.progress;

import br.com.stepup.execution.ExecutionExercise;
import br.com.stepup.execution.ExecutionSet;
import br.com.stepup.execution.LoadType;
import br.com.stepup.execution.WorkoutExecution;

/**
 * v0.1.2 — cálculos esportivos a partir das séries registradas. Regras:
 *  - só exercícios FEITOS entram (pulados e pendentes, não);
 *  - volume = Σ carga(kg) × repetições das séries com carga REGISTRADA (WEIGHT); lb é convertido para kg;
 *  - séries sem carga informada ou sem carga adicional entram nas séries/repetições, nunca no volume;
 *  - sem nenhuma série com carga, o volume é null (desconhecido), nunca zero.
 */
public final class TrainingMath {

    private TrainingMath() {
    }

    public record Totals(int exercisesDone, int exercisesSkipped, int sets, int reps, int weightedSets, int unknownLoadSets,
                         Double volumeKg) {
    }

    public static Totals totals(WorkoutExecution execution) {
        int done = 0, skipped = 0, sets = 0, reps = 0, weighted = 0, unknown = 0;
        double volume = 0;
        for (ExecutionExercise x : execution.getExercises()) {
            if (x.isSkipped()) skipped++;
            if (!x.isDone()) continue;
            done++;
            for (ExecutionSet s : x.getSets()) {
                sets++;
                reps += s.getPerformedReps();
                if (s.getLoadType() == LoadType.WEIGHT) {
                    weighted++;
                    volume += s.loadKg() * s.getPerformedReps();
                } else if (s.getLoadType() == null) {
                    unknown++;
                }
            }
        }
        return new Totals(done, skipped, sets, reps, weighted, unknown, weighted == 0 ? null : round(volume));
    }

    public static double round(double value) {
        return Math.round(value * 100.0) / 100.0;
    }
}

package br.com.stepup.execution;

import br.com.stepup.common.exception.FieldValidationException;
import br.com.stepup.execution.dto.SetRequest;
import br.com.stepup.workout.LoadUnit;
import br.com.stepup.workout.Loads;

import java.math.BigDecimal;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/** v0.1.2 — converte e valida séries recebidas (regras cruzadas que o Bean Validation não expressa). */
final class SetRequests {

    private SetRequests() {
    }

    static SetValues toValues(SetRequest r) {
        Map<String, String> errors = new LinkedHashMap<>();
        SetValues v = convert(r, "", errors);
        if (!errors.isEmpty()) throw new FieldValidationException(errors);
        return v;
    }

    static List<SetValues> toValues(List<SetRequest> list) {
        Map<String, String> errors = new LinkedHashMap<>();
        List<SetValues> out = new java.util.ArrayList<>();
        for (int i = 0; i < list.size(); i++) out.add(convert(list.get(i), "sets[" + i + "].", errors));
        if (!errors.isEmpty()) throw new FieldValidationException(errors);
        return out;
    }

    private static SetValues convert(SetRequest r, String prefix, Map<String, String> errors) {
        LoadUnit unit = Loads.unit(r.unit(), prefix + "unit", errors);
        LoadType type;
        String rawType = r.loadType() == null ? "" : r.loadType().trim().toUpperCase();
        switch (rawType) {
            case "" -> type = (r.load() != null || unit != null) ? LoadType.WEIGHT : null;
            case "NONE", "BODYWEIGHT" -> type = LoadType.NONE;
            case "WEIGHT" -> type = LoadType.WEIGHT;
            default -> {
                errors.put(prefix + "loadType", "Tipo de carga deve ser WEIGHT ou NONE.");
                type = null;
            }
        }
        BigDecimal value = r.load();
        if (type == LoadType.NONE && (value != null || unit != null)) {
            errors.put(prefix + "load", "Sem carga adicional não aceita valor de carga.");
        }
        if (type == LoadType.WEIGHT) {
            if (value == null) errors.put(prefix + "load", "Informe a carga usada.");
            if (unit == null && !errors.containsKey(prefix + "unit")) errors.put(prefix + "unit", "Informe a unidade da carga (kg ou lb).");
            if (value != null && unit != null) Loads.checkValue(value, unit, prefix + "load", errors);
        }
        if (r.rpe() != null && r.rpe().multiply(BigDecimal.valueOf(2)).stripTrailingZeros().scale() > 0) {
            errors.put(prefix + "rpe", "RPE em passos de 0,5 (ex.: 7, 7,5, 8).");
        }
        return new SetValues(r.reps() == null ? 0 : r.reps(), type,
                type == LoadType.WEIGHT ? value : null, type == LoadType.WEIGHT ? unit : null, r.rpe(), r.rir());
    }
}

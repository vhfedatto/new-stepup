package br.com.stepup.workout;

import java.math.BigDecimal;
import java.util.Map;

/**
 * v0.1.2 — validação de carga no backend (o banco tem os mesmos limites em CHECK). Mensagens por campo,
 * no formato fieldErrors. Precisão: até 2 casas decimais (ex.: 1,25 kg); faixa: > 0 e até 1000 kg / 2200 lb.
 */
public final class Loads {

    private Loads() {
    }

    /** Carga planejada (opcional): valor e unidade vêm juntos ou não vêm. Devolve a unidade normalizada. */
    public static LoadUnit planned(BigDecimal value, String unit, String field, Map<String, String> errors) {
        LoadUnit parsed = unit(unit, field + "Unit", errors);
        if (value == null && parsed == null) return null;
        if (value == null) {
            errors.put(field, "Informe a carga ou remova a unidade.");
            return null;
        }
        if (parsed == null) {
            if (!errors.containsKey(field + "Unit")) errors.put(field + "Unit", "Informe a unidade da carga (kg ou lb).");
            return null;
        }
        checkValue(value, parsed, field, errors);
        return parsed;
    }

    public static void checkValue(BigDecimal value, LoadUnit unit, String field, Map<String, String> errors) {
        if (value.signum() <= 0) {
            errors.put(field, "A carga precisa ser maior que zero.");
        } else if (value.stripTrailingZeros().scale() > 2) {
            errors.put(field, "Use no máximo 2 casas decimais na carga.");
        } else if (value.compareTo(unit.max()) > 0) {
            errors.put(field, "Carga acima do limite (" + unit.max().toPlainString() + " " + unit.name().toLowerCase() + ").");
        }
    }

    public static LoadUnit unit(String raw, String field, Map<String, String> errors) {
        try {
            return LoadUnit.parse(raw);
        } catch (IllegalArgumentException e) {
            errors.put(field, "Unidade de carga deve ser kg ou lb.");
            return null;
        }
    }
}

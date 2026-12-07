package br.com.stepup.execution;

import br.com.stepup.workout.LoadUnit;

import java.math.BigDecimal;
import java.util.LinkedHashMap;
import java.util.Map;

/** v0.1.2 — valores validados de uma série (o que vai para execution_sets). */
public record SetValues(int reps, LoadType loadType, BigDecimal loadValue, LoadUnit loadUnit, BigDecimal rpe, Integer rir) {

    /** Representação estável para auditoria de correções (sem dados pessoais além do próprio registro). */
    public Map<String, Object> asMap() {
        Map<String, Object> map = new LinkedHashMap<>();
        map.put("reps", reps);
        map.put("loadType", loadType == null ? null : loadType.name());
        map.put("load", loadValue == null ? null : loadValue.stripTrailingZeros().toPlainString());
        map.put("unit", loadUnit == null ? null : loadUnit.name());
        map.put("rpe", rpe == null ? null : rpe.stripTrailingZeros().toPlainString());
        map.put("rir", rir);
        return map;
    }
}

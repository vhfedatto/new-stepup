package br.com.stepup.workout;

import java.math.BigDecimal;
import java.math.RoundingMode;

/** v0.1.2 — unidade de carga. O valor e a unidade informados são guardados; kg só nos cálculos. */
public enum LoadUnit {
    KG(new BigDecimal("1000"), BigDecimal.ONE),
    LB(new BigDecimal("2200"), new BigDecimal("0.45359237"));

    private final BigDecimal max;
    private final BigDecimal toKg;

    LoadUnit(BigDecimal max, BigDecimal toKg) {
        this.max = max;
        this.toKg = toKg;
    }

    public BigDecimal max() {
        return max;
    }

    public double toKg(BigDecimal value) {
        return value.multiply(toKg).setScale(4, RoundingMode.HALF_UP).doubleValue();
    }

    /** "kg", "KG", " lb " → enum; null/blank → null; outro texto → IllegalArgumentException. */
    public static LoadUnit parse(String raw) {
        if (raw == null || raw.isBlank()) return null;
        return LoadUnit.valueOf(raw.trim().toUpperCase());
    }
}

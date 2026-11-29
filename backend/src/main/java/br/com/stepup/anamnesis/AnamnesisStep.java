package br.com.stepup.anamnesis;

import java.util.Arrays;
import java.util.Locale;

/** Etapa em que o aluno parou (para retomar no mesmo ponto, inclusive em outro aparelho). */
public enum AnamnesisStep {
    GENERAL, ACTIVITY, HEALTH, NUTRITION, GOALS, REVIEW;

    public String code() {
        return name().toLowerCase(Locale.ROOT);
    }

    public static AnamnesisStep fromCode(String code) {
        if (code == null) return null;
        return Arrays.stream(values()).filter(s -> s.code().equals(code)).findFirst().orElse(null);
    }
}

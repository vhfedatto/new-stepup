package br.com.stepup.user;

import java.text.Normalizer;
import java.util.Locale;
import java.util.Set;
import java.util.UUID;
import java.util.regex.Pattern;

/**
 * Regras do @username (V8): 3–30 caracteres, minúsculas, dígitos, ponto ou sublinhado; começa e termina
 * com letra/dígito. Comparação sempre pela forma normalizada (sem "@", sem acento, minúsculas).
 */
public final class Usernames {

    public static final Pattern FORMAT = Pattern.compile("^[a-z0-9][a-z0-9._]{1,28}[a-z0-9]$");

    /** Nomes que confundem (sistema, papéis) ou são do sistema (prefixo stepup). */
    private static final Set<String> RESERVED = Set.of(
            "admin", "administrador", "root", "suporte", "support", "sistema", "system", "api", "me", "null",
            "undefined", "personal", "aluno", "student", "help", "ajuda", "login", "settings", "ajustes",
            "nutricionista", "nutritionist", "nutricao", "nutrition");

    private Usernames() {
    }

    /** "  @Ana.Martins " → "ana.martins". Não valida; use {@link #isValid}. */
    public static String normalize(String raw) {
        if (raw == null) return null;
        String value = raw.trim();
        if (value.startsWith("@")) value = value.substring(1);
        return stripAccents(value).toLowerCase(Locale.ROOT);
    }

    public static boolean isValid(String normalized) {
        return normalized != null && FORMAT.matcher(normalized).matches() && !isReserved(normalized);
    }

    public static boolean isReserved(String normalized) {
        return RESERVED.contains(normalized) || normalized.startsWith("stepup");
    }

    /** Base legível a partir do nome: "Ana Beatriz Martins" → "ana.martins". */
    public static String baseFromName(String name) {
        String[] parts = stripAccents(name == null ? "" : name).toLowerCase(Locale.ROOT).replaceAll("[^a-z0-9 ]", " ").trim().split("\\s+");
        String base = parts.length == 0 || parts[0].isEmpty() ? "aluno"
                : parts.length == 1 ? parts[0] : parts[0] + "." + parts[parts.length - 1];
        return fit(base);
    }

    /** Usado só quando ninguém escolheu um username (ex.: contas criadas em testes). */
    static String fallbackFor(String email) {
        String local = email == null ? "" : email.trim().toLowerCase(Locale.ROOT).split("@")[0];
        String base = fit(local.replaceAll("[^a-z0-9._]", ""));
        String suffix = UUID.randomUUID().toString().replace("-", "").substring(0, 6);
        return fit(base.length() > 22 ? base.substring(0, 22) : base) + "." + suffix;
    }

    /** Garante tamanho e pontas válidas; completa nomes curtos. */
    static String fit(String candidate) {
        String value = candidate.replaceAll("^[._]+|[._]+$", "");
        if (value.length() > 26) value = value.substring(0, 26).replaceAll("[._]+$", "");
        if (value.length() < 3) value = (value + "user").substring(0, Math.max(3, value.length() + 4));
        if (isReserved(value)) value = value.length() > 21 ? value.substring(0, 21) + ".user" : value + ".user";
        return value;
    }

    private static String stripAccents(String value) {
        return Normalizer.normalize(value, Normalizer.Form.NFD).replaceAll("\\p{M}", "");
    }
}

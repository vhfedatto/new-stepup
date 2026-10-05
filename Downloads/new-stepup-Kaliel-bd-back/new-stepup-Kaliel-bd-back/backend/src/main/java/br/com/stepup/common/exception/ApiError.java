package br.com.stepup.common.exception;

import java.time.Instant;
import java.util.Map;

/** Formato único de erro que o front recebe em qualquer falha. */
public record ApiError(
        Instant timestamp,
        int status,
        String error,
        String message,
        String path,
        Map<String, String> fieldErrors
) {
    public static ApiError of(int status, String error, String message, String path) {
        return new ApiError(Instant.now(), status, error, message, path, Map.of());
    }
}

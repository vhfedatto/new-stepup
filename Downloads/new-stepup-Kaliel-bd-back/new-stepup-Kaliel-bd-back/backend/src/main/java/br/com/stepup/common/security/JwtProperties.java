package br.com.stepup.common.security;

import org.springframework.boot.context.properties.ConfigurationProperties;

import java.nio.charset.StandardCharsets;
import java.time.Duration;

/** stepup.security.jwt.* — ver .env.example (JWT_SECRET, JWT_EXPIRATION). */
@ConfigurationProperties("stepup.security.jwt")
public record JwtProperties(String secret, Duration expiration) {

    public JwtProperties {
        // HS256 exige chave de pelo menos 256 bits. Falha na subida em vez de emitir token fraco.
        if (secret == null || secret.getBytes(StandardCharsets.UTF_8).length < 32) {
            throw new IllegalStateException(
                    "Defina JWT_SECRET com pelo menos 32 caracteres (ver backend/.env.example)");
        }
        if (expiration == null) {
            expiration = Duration.ofHours(8);
        }
    }
}

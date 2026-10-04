package br.com.stepup.auth.dto;

import java.time.Instant;

/** O front guarda o token e o envia como "Authorization: Bearer <token>". */
public record LoginResponse(
        String token,
        String tokenType,
        Instant expiresAt,
        UserResponse user
) {
}

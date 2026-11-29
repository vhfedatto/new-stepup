package br.com.stepup.common.exception;

import java.util.Map;

/**
 * v1.1.2 — 409 ligado a um campo (ex.: e-mail ou username já em uso no cadastro). Mesmo formato do ApiError,
 * com fieldErrors = { campo: mensagem }, para o cliente destacar o campo certo.
 */
public class FieldConflictException extends ConflictException {

    private final String field;

    public FieldConflictException(String field, String message) {
        super(message);
        this.field = field;
    }

    public Map<String, String> fieldErrors() {
        return Map.of(field, getMessage());
    }
}

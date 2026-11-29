package br.com.stepup.common.exception;

import java.util.Map;

/**
 * 400 "Dados inválidos" com fieldErrors, para regras que dependem do conjunto (ex.: o mínimo para concluir
 * a anamnese). Mesmo formato da validação de Bean Validation, então o cliente trata igual.
 */
public class FieldValidationException extends RuntimeException {

    private final Map<String, String> fieldErrors;

    public FieldValidationException(Map<String, String> fieldErrors) {
        super("Dados inválidos");
        this.fieldErrors = Map.copyOf(fieldErrors);
    }

    public Map<String, String> getFieldErrors() {
        return fieldErrors;
    }
}

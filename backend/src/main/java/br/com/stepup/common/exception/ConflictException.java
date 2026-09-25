package br.com.stepup.common.exception;

/** 409 — violação de regra de unicidade/estado (ex.: email duplicado). */
public class ConflictException extends RuntimeException {
    public ConflictException(String message) {
        super(message);
    }
}

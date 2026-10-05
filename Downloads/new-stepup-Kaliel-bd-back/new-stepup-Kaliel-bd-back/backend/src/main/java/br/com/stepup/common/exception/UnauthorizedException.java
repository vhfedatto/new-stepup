package br.com.stepup.common.exception;

/** 401 — não foi possível identificar o usuário autenticado. */
public class UnauthorizedException extends RuntimeException {
    public UnauthorizedException(String message) {
        super(message);
    }
}

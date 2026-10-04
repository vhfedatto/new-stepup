package br.com.stepup.common.exception;

/** 404 — reutilizável por qualquer domínio (alunos, exercícios, treinos). */
public class NotFoundException extends RuntimeException {
    public NotFoundException(String resource, Object id) {
        super(resource + " não encontrado(a) com id " + id);
    }
}

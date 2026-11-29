package br.com.stepup.user;

/**
 * Papéis. Gravado como texto em users.role (CHECK no banco: V1, ampliado na V12).
 * v1.2.0 (v0.1.1): NUTRITIONIST usa a mesma conta/login JWT dos demais papéis.
 */
public enum Role {
    PERSONAL,
    STUDENT,
    NUTRITIONIST
}

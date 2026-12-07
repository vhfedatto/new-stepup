package br.com.stepup.execution;

/**
 * Estado da execução de um treino. "Não iniciada" = não existe execução em andamento.
 * v0.1.2: CANCELLED = o aluno descartou a execução em andamento (o registro fica; não conta como treino feito).
 */
public enum ExecutionStatus {
    IN_PROGRESS,
    COMPLETED,
    CANCELLED
}

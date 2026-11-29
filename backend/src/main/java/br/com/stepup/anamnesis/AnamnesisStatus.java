package br.com.stepup.anamnesis;

/**
 * NOT_STARTED não é gravado (não há linha); IN_PROGRESS = rascunho sem nenhuma conclusão;
 * COMPLETED = uma revisão concluída; UPDATED = mais de uma (o aluno atualizou depois de concluir).
 */
public enum AnamnesisStatus {
    NOT_STARTED,
    IN_PROGRESS,
    COMPLETED,
    UPDATED
}

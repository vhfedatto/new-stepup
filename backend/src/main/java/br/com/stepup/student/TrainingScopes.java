package br.com.stepup.student;

/**
 * v0.1.2 — o que o aluno compartilha com UM personal além dos treinos que esse personal prescreveu.
 * Tudo nasce desligado (inclusive nos vínculos existentes) e é zerado ao encerrar ou ao vincular de novo.
 *  - independentWorkouts: ver os treinos próprios atuais (somente leitura);
 *  - history: ver o histórico completo de execuções (próprias e de outros profissionais, sem identificá-los);
 *  - metrics: evolução de cargas e métricas esportivas calculadas sobre todo o histórico.
 */
public record TrainingScopes(boolean independentWorkouts, boolean history, boolean metrics) {

    public static final TrainingScopes NONE = new TrainingScopes(false, false, false);
}

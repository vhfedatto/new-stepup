package br.com.stepup.anamnesis;

/**
 * Escopos da anamnese que o aluno concede a UM vínculo (v0.1.1). Tudo nasce desligado: aceitar o vínculo
 * não é consentimento para a anamnese.
 *  - activity: atividade física + objetivos de treino;
 *  - health: saúde e limitações (dado sensível);
 *  - nutrition: hábitos alimentares + objetivos com a alimentação.
 * Rotina diária e observações gerais acompanham qualquer escopo concedido (o formulário avisa o aluno).
 */
public record AnamnesisScopes(boolean activity, boolean health, boolean nutrition) {

    public static final AnamnesisScopes NONE = new AnamnesisScopes(false, false, false);

    public boolean any() {
        return activity || health || nutrition;
    }
}

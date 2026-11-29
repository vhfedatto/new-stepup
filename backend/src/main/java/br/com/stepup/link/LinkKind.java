package br.com.stepup.link;

/**
 * Finalidade da solicitação de vínculo (V12). O fluxo é o mesmo (pendente → aceita/recusada/cancelada);
 * o vínculo criado no aceite é que muda: TRAINING → students (personal), NUTRITION → nutrition_links.
 */
public enum LinkKind {
    TRAINING,
    NUTRITION
}

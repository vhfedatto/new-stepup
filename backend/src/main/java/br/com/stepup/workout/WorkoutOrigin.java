package br.com.stepup.workout;

/**
 * v0.1.2 — origem do treino (CHECK ck_workouts_origin, V13).
 *  - PRESCRIBED: prescrito por um personal a um vínculo; autor = personal; regras de edição do personal.
 *  - INDEPENDENT: criado pelo próprio aluno; autor = titular; sem personal nem vínculo.
 * Vincular-se depois a um profissional nunca muda a origem, a autoria ou o titular.
 */
public enum WorkoutOrigin {
    PRESCRIBED,
    INDEPENDENT
}

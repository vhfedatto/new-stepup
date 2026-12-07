package br.com.stepup.execution;

/**
 * v0.1.2 — carga de uma série. Ausente (null) = carga NÃO INFORMADA (nunca tratada como zero).
 *  - NONE: exercício sem carga adicional (peso corporal);
 *  - WEIGHT: carga registrada, com valor e unidade originais.
 */
public enum LoadType {
    NONE,
    WEIGHT
}

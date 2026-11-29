/**
 * v1.1.1 — plano PURO da importação do catálogo (sem rede). Usado por scripts/seed-exercises.mjs e testado em
 * scripts/test/exercise-catalog.test.mjs. Mesma normalização do front (src/services/exerciseCatalog.ts).
 */
export const slugify = text => text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')

/** Limites do contrato da API (ExerciseRequest). */
export const LIMITS = { name: 120, muscleGroup: 60, description: 1000 }

const keysOf = entry => [entry.slug, slugify(entry.name), ...(entry.aliases ?? []).map(slugify)]

/**
 * Compara o catálogo com a biblioteca ATIVA do personal (GET /exercises). Um exercício já existe se o nome
 * normalizado da biblioteca bate com o slug, o nome ou um alias do catálogo — inclusive os cadastrados à mão.
 * Nada existente é alterado ou removido. Limitação conhecida: um exercício que o personal DESATIVOU não aparece
 * em GET /exercises e, se estiver no catálogo, é oferecido de novo.
 * @returns {{ create: object[], existing: {entry: object, as: string}[] }}
 */
export function planImport(catalog, library) {
  const bySlug = new Map(library.map(exercise => [slugify(exercise.name), exercise.name]))
  const create = []
  const existing = []
  for (const entry of catalog) {
    const match = keysOf(entry).find(key => bySlug.has(key))
    if (match) { existing.push({ entry, as: bySlug.get(match) }); continue }
    create.push({ name: entry.name, muscleGroup: entry.muscleGroup, description: entry.description })
    for (const key of keysOf(entry)) bySlug.set(key, entry.name) // protege contra duplicatas no próprio catálogo
  }
  return { create, existing }
}

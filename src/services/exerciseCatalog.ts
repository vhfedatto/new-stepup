import catalog from '../data/exercise-catalog.json'
import { Exercise } from './exercises'

/**
 * Metadados de APRESENTAÇÃO dos exercícios (equipamento e orientações), guardados só no front.
 * A API persiste apenas name / muscleGroup / description; nada daqui vai em payload.
 * Associação por slug do nome (ou aliases): exercício sem correspondência continua funcionando, só sem extras.
 */
export type CatalogEntry = {
  slug: string
  name: string
  aliases: string[]
  muscleGroup: string
  equipment: string
  description: string
  steps: string[]
}

export const CATALOG: CatalogEntry[] = catalog.exercises

/** "Leg press 45°" → "leg-press-45" (sem acento, sem caixa, sem símbolos). */
export function slugify(text: string) {
  return text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
}

const bySlug = new Map<string, CatalogEntry>()
for (const entry of CATALOG) {
  for (const key of [entry.slug, slugify(entry.name), ...entry.aliases.map(slugify)]) bySlug.set(key, entry)
}

export function catalogFor(exercise: Pick<Exercise, 'name'>): CatalogEntry | undefined {
  return bySlug.get(slugify(exercise.name))
}

/** Ordem de exibição dos grupos; grupos livres do personal vêm depois, em ordem alfabética. */
export const GROUP_ORDER = ['Peito', 'Costas', 'Pernas', 'Ombros', 'Braços', 'Core', 'Cardio']

export const EQUIPMENT = [...new Set(CATALOG.map(entry => entry.equipment))].sort((a, b) => a.localeCompare(b, 'pt-BR'))

/**
 * Registro gerado por testes automatizados/roteiros (E2E, CRUD, demo): nome com carimbo de tempo
 * de 13 dígitos (Date.now()). Usado SÓ em desenvolvimento para ocultar da visão principal;
 * em produção nada é ocultado por nome.
 */
export function looksLikeTestRecord(exercise: Pick<Exercise, 'name'>) {
  return /\d{13}/.test(exercise.name)
}

export const HIDE_TEST_RECORDS_AVAILABLE = import.meta.env.DEV

const RECENT_KEY = 'stepup.recentExercises'

/** Exercícios criados/editados nesta sessão nunca são ocultados (o usuário acabou de mexer neles). */
export function rememberRecentExercise(id: number) {
  try {
    const ids = new Set<number>(JSON.parse(sessionStorage.getItem(RECENT_KEY) ?? '[]'))
    ids.add(id)
    sessionStorage.setItem(RECENT_KEY, JSON.stringify([...ids]))
  } catch { /* sem storage: nada a lembrar */ }
}

export function recentExerciseIds(): Set<number> {
  try { return new Set(JSON.parse(sessionStorage.getItem(RECENT_KEY) ?? '[]')) } catch { return new Set() }
}

const HIDE_KEY = 'stepup.dev.hideTestRecords'

export function getHideTestRecords() {
  if (!HIDE_TEST_RECORDS_AVAILABLE) return false
  try { return localStorage.getItem(HIDE_KEY) !== 'false' } catch { return true }
}

export function setHideTestRecords(hide: boolean) {
  try { localStorage.setItem(HIDE_KEY, String(hide)) } catch { /* sem storage */ }
}

import { apiFetch, apiRequest } from './api'
import { Execution, WorkoutOrigin } from './workouts'

/** v0.1.2 — histórico completo e paginado de sessões concluídas (dados reais; nada é estimado). */
export interface HistoryItem {
  sessionId: number
  executionId: number | null
  workoutId: number
  workoutName: string
  origin: WorkoutOrigin
  /** null quando a autoria é de outro profissional que o leitor não pode ver. */
  authorName: string | null
  otherProfessional: boolean
  completedAt: string
  /** false = conclusão antiga, sem registro por exercício. */
  detailed: boolean
  exercisesDone: number | null
  exercisesSkipped: number | null
  exercisesTotal: number | null
  sets: number | null
  reps: number | null
  /** null = nenhuma série com carga registrada (desconhecido ≠ zero). */
  volumeKg: number | null
}

export type Option = { id: number; name: string }

export interface HistoryPage {
  items: HistoryItem[]
  page: number
  size: number
  totalItems: number
  totalPages: number
  scope: 'OWNER' | 'ALL_SHARED' | 'OWN_PRESCRIPTIONS'
  filters: { exercises: Option[]; workouts: Option[] }
}

export type HistoryFilter = { from?: string; to?: string; exerciseId?: number; workoutId?: number; origin?: WorkoutOrigin; page?: number; size?: number }

export interface Totals {
  exercisesDone: number
  exercisesSkipped: number
  sets: number
  reps: number
  weightedSets: number
  unknownLoadSets: number
  volumeKg: number | null
}

export interface CorrectionView {
  id: number
  position: number
  exerciseName: string
  setNumber: number | null
  previous: Record<string, unknown>
  next: Record<string, unknown>
  reason: string
  correctedByName: string | null
  correctedAt: string
}

export interface ExecutionDetail {
  execution: Execution
  authorName: string | null
  otherProfessional: boolean
  totals: Totals
  corrections: CorrectionView[]
}

const zone = () => {
  try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'America/Sao_Paulo' } catch { return 'America/Sao_Paulo' }
}

function query(filter: HistoryFilter) {
  const params = new URLSearchParams({ tz: zone() })
  for (const [key, value] of Object.entries(filter)) if (value !== undefined && value !== '' && value !== null) params.set(key, String(value))
  return `?${params}`
}

export const getMyHistory = (filter: HistoryFilter = {}) => apiRequest<HistoryPage>(`/me/history${query(filter)}`)
export const getMyExecution = (id: number | string) => apiRequest<ExecutionDetail>(`/me/executions/${id}`)

export type CorrectionInput = {
  position: number
  setNumber?: number
  set?: { reps: number; loadType?: 'NONE' | 'WEIGHT'; load?: number; unit?: 'KG' | 'LB'; rpe?: number; rir?: number }
  note?: string
  reason: string
}

export const correctExecution = (id: number | string, body: CorrectionInput) =>
  apiRequest<ExecutionDetail>(`/me/executions/${id}/corrections`, { method: 'POST', body })

// ---------------------------------------------------------------- personal (somente leitura, dentro do autorizado)
export const getStudentHistory = (linkId: number | string, filter: HistoryFilter = {}) =>
  apiRequest<HistoryPage>(`/students/${linkId}/history${query(filter)}`)
export const getStudentExecution = (linkId: number | string, executionId: number | string) =>
  apiRequest<ExecutionDetail>(`/students/${linkId}/executions/${executionId}`)

/** v0.1.2 — exportação dos dados do titular. Exige a senha atual; devolve o arquivo JSON para download. */
export async function exportMyData(password: string): Promise<{ blob: Blob; filename: string }> {
  const response = await apiFetch('/me/export', { method: 'POST', body: { password } })
  const disposition = response.headers.get('Content-Disposition') ?? ''
  const filename = /filename="([^"]+)"/.exec(disposition)?.[1] ?? `stepup-export-${new Date().toISOString().slice(0, 10)}.json`
  return { blob: await response.blob(), filename }
}

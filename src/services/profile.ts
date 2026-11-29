import { ApiError, apiFetch, apiRequest } from './api'

/** Ficha física (v0.1.8). Fonte de verdade: API/PostgreSQL. Nada aqui é guardado no navegador. */
export type TrainingGoal = 'HYPERTROPHY' | 'STRENGTH' | 'ENDURANCE' | 'CONDITIONING' | 'MOBILITY' | 'WELLBEING'

export const GOALS: { value: TrainingGoal; label: string }[] = [
  { value: 'HYPERTROPHY', label: 'Hipertrofia' },
  { value: 'STRENGTH', label: 'Força' },
  { value: 'ENDURANCE', label: 'Resistência' },
  { value: 'CONDITIONING', label: 'Condicionamento físico' },
  { value: 'MOBILITY', label: 'Mobilidade' },
  { value: 'WELLBEING', label: 'Bem-estar geral' },
]

export const goalLabel = (goal: TrainingGoal | null | undefined) => GOALS.find(g => g.value === goal)?.label ?? null

export interface Profile {
  userId: number
  name: string
  username: string
  birthDate: string | null
  goal: TrainingGoal | null
  updatedAt: string | null
  updatedByName: string | null
  current: { weightKg: number | null; weightMeasuredAt: string | null; heightCm: number | null; heightMeasuredAt: string | null }
}

export interface MeasurementRevision {
  action: 'CORRECTED' | 'DISCARDED'
  previousWeightKg: number | null
  previousHeightCm: number | null
  newWeightKg: number | null
  newHeightCm: number | null
  source: 'STUDENT' | 'PERSONAL'
  revisedById: number
  revisedByName: string | null
  revisedAt: string
}

export interface Measurement {
  id: number
  measuredAt: string
  weightKg: number | null
  heightCm: number | null
  source: 'STUDENT' | 'PERSONAL'
  recordedById: number
  recordedByName: string | null
  createdAt: string
  /** v1.1.1: correção (mesmo id e data; valor anterior na auditoria) e descarte (fora do atual e dos gráficos). */
  revisedAt: string | null
  revisedByName: string | null
  revisionCount: number
  discarded: boolean
  discardedAt: string | null
  discardedByName: string | null
  revisions: MeasurementRevision[]
}

/** Visão do personal: permissões do vínculo; profile = null quando o aluno não autorizou a visualização. */
export interface PersonalProfile {
  canViewMeasurements: boolean
  canEditMeasurements: boolean
  profile: Profile | null
}

export type ProfileInput = { birthDate: string | null; goal: TrainingGoal | null }
export type MeasurementInput = { weightKg?: number; heightCm?: number; measuredAt?: string; allowSameDay?: boolean; timeZone?: string }
export type CorrectionInput = { weightKg: number | null; heightCm: number | null }

/** Fuso do aparelho: o backend decide "mesmo dia" no calendário de quem registra. */
export const deviceTimeZone = () => {
  try { return Intl.DateTimeFormat().resolvedOptions().timeZone || undefined } catch { return undefined }
}

/** 409 SAME_DAY_MEASUREMENT: já existe observação válida do mesmo tipo no dia; traz as existentes. */
export function sameDayConflict(error: unknown): Measurement[] | null {
  if (!(error instanceof ApiError) || error.status !== 409 || error.code !== 'SAME_DAY_MEASUREMENT') return null
  const existing = (error.payload as { existing?: Measurement[] } | undefined)?.existing
  return Array.isArray(existing) ? existing : []
}

/**
 * Cada TENTATIVA de registro leva uma chave (Idempotency-Key). Quem chama guarda a chave até o sucesso:
 * repetir o envio (duplo clique, retry) devolve a mesma medida, sem duplicar.
 */
async function postMeasurement(path: string, data: MeasurementInput, key: string) {
  const response = await apiFetch(path, { method: 'POST', body: { timeZone: deviceTimeZone(), ...data }, headers: { 'Idempotency-Key': key } })
  return await response.json() as Measurement
}

// ---------------------------------------------------------------- aluno (titular)

export const getMyProfile = () => apiRequest<Profile>('/me/profile')
export const updateMyProfile = (data: ProfileInput) => apiRequest<Profile>('/me/profile', { method: 'PUT', body: data })
export const listMyMeasurements = () => apiRequest<Measurement[]>('/me/measurements')
export const addMyMeasurement = (data: MeasurementInput, key: string) => postMeasurement('/me/measurements', data, key)
export const correctMyMeasurement = (id: number, data: CorrectionInput) => apiRequest<Measurement>(`/me/measurements/${id}`, { method: 'PUT', body: data })
export const discardMyMeasurement = (id: number) => apiRequest<Measurement>(`/me/measurements/${id}/discard`, { method: 'POST' })

// ---------------------------------------------------------------- personal (pelo vínculo)

export const getStudentProfile = (linkId: number | string) => apiRequest<PersonalProfile>(`/students/${linkId}/profile`)
export const updateStudentProfile = (linkId: number | string, data: ProfileInput) =>
  apiRequest<PersonalProfile>(`/students/${linkId}/profile`, { method: 'PUT', body: data })
export const listStudentMeasurements = (linkId: number | string) => apiRequest<Measurement[]>(`/students/${linkId}/measurements`)
export const addStudentMeasurement = (linkId: number | string, data: MeasurementInput, key: string) =>
  postMeasurement(`/students/${linkId}/measurements`, data, key)
export const correctStudentMeasurement = (linkId: number | string, id: number, data: CorrectionInput) =>
  apiRequest<Measurement>(`/students/${linkId}/measurements/${id}`, { method: 'PUT', body: data })
export const discardStudentMeasurement = (linkId: number | string, id: number) =>
  apiRequest<Measurement>(`/students/${linkId}/measurements/${id}/discard`, { method: 'POST' })

/**
 * Operações de medida de UM titular, para os componentes da ficha serem os mesmos nas duas visões
 * (aluno e personal), com regras de acesso diferentes decididas no backend.
 */
export type MeasurementOps = {
  add: (data: MeasurementInput, key: string) => Promise<Measurement>
  correct: (id: number, data: CorrectionInput) => Promise<Measurement>
  discard: (id: number) => Promise<Measurement>
}

export const myMeasurementOps: MeasurementOps = { add: addMyMeasurement, correct: correctMyMeasurement, discard: discardMyMeasurement }

export const studentMeasurementOps = (linkId: number | string): MeasurementOps => ({
  add: (data, key) => addStudentMeasurement(linkId, data, key),
  correct: (id, data) => correctStudentMeasurement(linkId, id, data),
  discard: id => discardStudentMeasurement(linkId, id),
})

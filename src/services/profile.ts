import { apiFetch, apiRequest } from './api'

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

export interface Measurement {
  id: number
  measuredAt: string
  weightKg: number | null
  heightCm: number | null
  source: 'STUDENT' | 'PERSONAL'
  recordedById: number
  recordedByName: string | null
  createdAt: string
}

/** Visão do personal: permissões do vínculo; profile = null quando o aluno não autorizou a visualização. */
export interface PersonalProfile {
  canViewMeasurements: boolean
  canEditMeasurements: boolean
  profile: Profile | null
}

export type ProfileInput = { birthDate: string | null; goal: TrainingGoal | null }
export type MeasurementInput = { weightKg?: number; heightCm?: number; measuredAt?: string }

/**
 * Cada TENTATIVA de registro leva uma chave (Idempotency-Key). Quem chama guarda a chave até o sucesso:
 * repetir o envio (duplo clique, retry) devolve a mesma medida, sem duplicar.
 */
async function postMeasurement(path: string, data: MeasurementInput, key: string) {
  const response = await apiFetch(path, { method: 'POST', body: data, headers: { 'Idempotency-Key': key } })
  return await response.json() as Measurement
}

// ---------------------------------------------------------------- aluno (titular)

export const getMyProfile = () => apiRequest<Profile>('/me/profile')
export const updateMyProfile = (data: ProfileInput) => apiRequest<Profile>('/me/profile', { method: 'PUT', body: data })
export const listMyMeasurements = () => apiRequest<Measurement[]>('/me/measurements')
export const addMyMeasurement = (data: MeasurementInput, key: string) => postMeasurement('/me/measurements', data, key)

// ---------------------------------------------------------------- personal (pelo vínculo)

export const getStudentProfile = (linkId: number | string) => apiRequest<PersonalProfile>(`/students/${linkId}/profile`)
export const updateStudentProfile = (linkId: number | string, data: ProfileInput) =>
  apiRequest<PersonalProfile>(`/students/${linkId}/profile`, { method: 'PUT', body: data })
export const listStudentMeasurements = (linkId: number | string) => apiRequest<Measurement[]>(`/students/${linkId}/measurements`)
export const addStudentMeasurement = (linkId: number | string, data: MeasurementInput, key: string) =>
  postMeasurement(`/students/${linkId}/measurements`, data, key)

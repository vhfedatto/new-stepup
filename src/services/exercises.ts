import { ApiError, apiRequest } from './api'

export interface Exercise {
  id: number
  name: string
  muscleGroup: string | null
  description: string | null
  createdAt: string
  /** v0.1.2: CATALOG (global), CUSTOM (do aluno) ou PROFESSIONAL (biblioteca do personal). */
  source?: 'CATALOG' | 'CUSTOM' | 'PROFESSIONAL'
  equipment?: string | null
  active?: boolean
}

export type ExerciseInput = { name: string; muscleGroup?: string; description?: string }

export function listExercises() {
  return apiRequest<unknown>('/exercises').then(value => {
    if (!Array.isArray(value)) throw new ApiError(0, 'O servidor devolveu uma lista de exercícios inválida.')
    return value as Exercise[]
  })
}

export function getExercise(id: number | string) {
  return apiRequest<Exercise>(`/exercises/${id}`)
}

export function createExercise(data: ExerciseInput) {
  return apiRequest<Exercise>('/exercises', { method: 'POST', body: data })
}

export function updateExercise(id: number | string, data: ExerciseInput) {
  return apiRequest<Exercise>(`/exercises/${id}`, { method: 'PUT', body: data })
}

/** Desativa: some da biblioteca, mas continua nos treinos que já o usam. */
export function deleteExercise(id: number | string) {
  return apiRequest<void>(`/exercises/${id}`, { method: 'DELETE' })
}

// ---------------------------------------------------------------- aluno (v0.1.2)

/** Catálogo global + exercícios próprios do aluno (nunca os privados de outros usuários). */
export function listMyExercises() {
  return apiRequest<unknown>('/me/exercises').then(value => {
    if (!Array.isArray(value)) throw new ApiError(0, 'O servidor devolveu uma lista de exercícios inválida.')
    return value as Exercise[]
  })
}

export type MyExerciseInput = { name: string; muscleGroup?: string; equipment?: string; description?: string }

export const createMyExercise = (data: MyExerciseInput) => apiRequest<Exercise>('/me/exercises', { method: 'POST', body: data })
export const updateMyExercise = (id: number, data: MyExerciseInput) => apiRequest<Exercise>(`/me/exercises/${id}`, { method: 'PUT', body: data })
/** Arquiva o exercício próprio: some das escolhas, mas o histórico continua com ele. */
export const archiveMyExercise = (id: number) => apiRequest<void>(`/me/exercises/${id}`, { method: 'DELETE' })

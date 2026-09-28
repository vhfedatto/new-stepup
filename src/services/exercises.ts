import { apiRequest } from './api'

export interface Exercise {
  id: number
  name: string
  muscleGroup: string | null
  description: string | null
  createdAt: string
}

export type ExerciseInput = { name: string; muscleGroup?: string; description?: string }

export function listExercises() {
  return apiRequest<Exercise[]>('/exercises')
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

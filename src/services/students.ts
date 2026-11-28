import { ApiError, apiRequest } from './api'
import type { TrainingGoal } from './profile'

export interface Student {
  id: number
  name: string
  email: string
  phone: string | null
  birthDate: string | null
  notes: string | null
  createdAt: string
  updatedAt: string
  /** v0.1.8 */
  username: string
  origin: 'CREATED' | 'LINKED'
  canViewMeasurements: boolean
  canEditMeasurements: boolean
}

/** password: obrigatória no cadastro (login inicial do aluno); na edição, vazia = manter a atual. */
export type StudentInput = {
  name: string
  email: string
  password?: string
  /** Só no cadastro (v0.1.8): @username opcional e ficha inicial opcional. */
  username?: string
  goal?: TrainingGoal
  weightKg?: number
  heightCm?: number
}

export function listStudents() {
  return apiRequest<unknown>('/students').then(value => {
    if (!Array.isArray(value)) throw new ApiError(0, 'O servidor devolveu uma lista de alunos inválida.')
    return value as Student[]
  })
}

export function getStudentById(id: number | string) {
  return apiRequest<Student>(`/students/${id}`)
}

export function createStudent(data: StudentInput) {
  return apiRequest<Student>('/students', { method: 'POST', body: data })
}

export function updateStudent(id: number | string, data: StudentInput) {
  const body = { ...data, password: data.password ? data.password : undefined }
  return apiRequest<Student>(`/students/${id}`, { method: 'PUT', body })
}

/** Desativa o aluno (e o login dele). Treinos e conclusões continuam no histórico. */
export function deleteStudent(id: number | string) {
  return apiRequest<void>(`/students/${id}`, { method: 'DELETE' })
}

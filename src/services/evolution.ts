import { apiRequest } from './api'

/** Dashboards de evolução (v0.1.8). Calculados no backend a partir de registros reais. */
export type EvolutionRange = '30d' | '90d' | 'all'

export interface Evolution {
  range: EvolutionRange
  from: string | null
  to: string
  timeZone: string
  summary: { completedSessions: number; totalCompletedSessions: number; detailedSessions: number; exercisesPerformed: number; lastCompletedAt: string | null }
  weekly: { weekStart: string; count: number }[]
  monthly: { month: string; count: number }[]
  recentSessions: { sessionId: number; workoutId: number; workoutName: string; completedAt: string; detailed: boolean; exercisesDone: number; exercisesTotal: number }[]
  exercises: { exerciseId: number; name: string; muscleGroup: string | null; points: { completedAt: string; sets: number; totalReps: number; reps: number[]; prescribedSets: number; prescribedReps: number }[] }[]
  /** OWNER = o próprio aluno; VIEW = personal autorizado; NONE = sem permissão (measurements = null). */
  measurementsAccess: 'OWNER' | 'VIEW' | 'NONE'
  measurements: {
    currentWeightKg: number | null
    weightMeasuredAt: string | null
    currentHeightCm: number | null
    heightMeasuredAt: string | null
    weight: { measuredAt: string; weightKg: number }[]
  } | null
}

const zone = () => {
  try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'America/Sao_Paulo' } catch { return 'America/Sao_Paulo' }
}

const query = (range: EvolutionRange) => `?range=${range}&tz=${encodeURIComponent(zone())}`

export const getMyEvolution = (range: EvolutionRange) => apiRequest<Evolution>(`/me/evolution${query(range)}`)
export const getStudentEvolution = (linkId: number | string, range: EvolutionRange) =>
  apiRequest<Evolution>(`/students/${linkId}/evolution${query(range)}`)

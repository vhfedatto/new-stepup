import { apiRequest } from './api'

/** Dashboards de evolução (v0.1.8). Calculados no backend a partir de registros reais. */
export type EvolutionRange = '30d' | '90d' | 'all'

export interface Evolution {
  range: EvolutionRange
  from: string | null
  to: string
  timeZone: string
  /** v0.1.2: trainingDays, totalSets, totalReps, weightedSets, volumeKg (null = nenhuma série com carga registrada). */
  summary: {
    completedSessions: number; totalCompletedSessions: number; detailedSessions: number; exercisesPerformed: number; lastCompletedAt: string | null
    trainingDays?: number; totalSets?: number; totalReps?: number; weightedSets?: number; volumeKg?: number | null
  }
  weekly: { weekStart: string; count: number; sets?: number; volumeKg?: number | null }[]
  monthly: { month: string; count: number; sets?: number; volumeKg?: number | null }[]
  recentSessions: { sessionId: number; workoutId: number; workoutName: string; completedAt: string; detailed: boolean; exercisesDone: number; exercisesTotal: number; executionId?: number | null; origin?: 'PRESCRIBED' | 'INDEPENDENT' }[]
  exercises: {
    exerciseId: number; name: string; muscleGroup: string | null
    points: { completedAt: string; sets: number; totalReps: number; reps: number[]; prescribedSets: number; prescribedReps: number; executionId?: number; maxLoadKg?: number | null; volumeKg?: number | null }[]
    /** Maior carga registrada no período (valor e unidade originais + kg); null = nunca houve carga registrada. */
    maxLoad?: { load: number; unit: 'KG' | 'LB'; loadKg: number; reps: number; completedAt: string } | null
  }[]
  /** OWNER = o próprio aluno; ALL_SHARED = personal com permissão de métricas; OWN_PRESCRIPTIONS = só o que ele prescreveu. */
  trainingScope?: 'OWNER' | 'ALL_SHARED' | 'OWN_PRESCRIPTIONS'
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

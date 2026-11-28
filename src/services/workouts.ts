import { ApiError, apiFetch, apiRequest } from './api'

export interface WorkoutSummary {
  id: number
  name: string
  active: boolean
  studentId: number
  studentName: string
  createdAt: string
  completionCount: number
  lastCompletedAt: string | null
  /** v0.1.9: execução iniciada e não finalizada (null/ausente = nenhuma). Vem da API, junto da lista. */
  inProgress?: { startedAt: string; doneCount: number; total: number } | null
}

export interface WorkoutItem {
  position: number
  exerciseId: number
  name: string
  muscleGroup: string | null
  sets: number
  repetitions: number
  restSeconds: number | null
}

export interface WorkoutDetail {
  id: number
  name: string
  active: boolean
  studentId: number
  studentName: string
  createdAt: string
  exercises: WorkoutItem[]
}

export interface WorkoutSession {
  id: number
  workoutId: number
  completedAt: string
}

/** A ordem do array define a ordem de execução no treino. */
export type WorkoutInput = {
  studentId: number
  name: string
  exercises: { exerciseId: number; sets: number; repetitions: number; restSeconds?: number }[]
}

function listArray<T>(path: string) {
  return apiRequest<unknown>(path).then(value => {
    if (!Array.isArray(value)) throw new ApiError(0, 'O servidor devolveu uma lista de treinos inválida.')
    return value as T[]
  })
}

// ---------------------------------------------------------------- personal

export function createWorkout(data: WorkoutInput) {
  return apiRequest<WorkoutDetail>('/workouts', { method: 'POST', body: data })
}

export type WorkoutStatus = 'active' | 'archived'

/** GET /workouts (ativos, contrato original) ou GET /workouts?status=archived. */
export function listWorkouts(status: WorkoutStatus = 'active') {
  return listArray<WorkoutSummary>(status === 'archived' ? '/workouts?status=archived' : '/workouts')
}

export function listStudentWorkouts(studentId: number | string) {
  return listArray<WorkoutSummary>(`/students/${studentId}/workouts`)
}

export function getWorkout(id: number | string) {
  return apiRequest<WorkoutDetail>(`/workouts/${id}`)
}

export function listWorkoutSessions(id: number | string) {
  return listArray<WorkoutSession>(`/workouts/${id}/sessions`)
}

/** Edição (v0.1.7). O aluno não muda. Treino já concluído: só o nome (a API responde 409 se a estrutura mudar). */
export type WorkoutUpdateInput = Omit<WorkoutInput, 'studentId'>

export function updateWorkout(id: number | string, data: WorkoutUpdateInput) {
  return apiRequest<WorkoutDetail>(`/workouts/${id}`, { method: 'PUT', body: data })
}

/** ARQUIVAR: some para o aluno; o personal consulta; conclusões preservadas. Reversível. */
export function archiveWorkout(id: number | string) {
  return apiRequest<void>(`/workouts/${id}/archive`, { method: 'POST' })
}

export function restoreWorkout(id: number | string) {
  return apiRequest<WorkoutDetail>(`/workouts/${id}/restore`, { method: 'POST' })
}

/** EXCLUIR de verdade: só para treino sem conclusões (a API responde 409 se houver histórico). */
export function deleteWorkoutPermanently(id: number | string) {
  return apiRequest<void>(`/workouts/${id}/permanent`, { method: 'DELETE' })
}

export type StudentWorkoutStats = { count: number; completions: number; lastCompletedAt: string | null; inProgress: number }

/** Agrupa os resumos de GET /workouts por aluno (só dados reais da API, sem chamadas extras). */
export function statsByStudent(workouts: WorkoutSummary[]) {
  const stats = new Map<number, StudentWorkoutStats>()
  for (const workout of workouts) {
    const current = stats.get(workout.studentId) ?? { count: 0, completions: 0, lastCompletedAt: null, inProgress: 0 }
    current.count += 1
    if (workout.inProgress) current.inProgress += 1
    current.completions += workout.completionCount
    if (workout.lastCompletedAt && (!current.lastCompletedAt || workout.lastCompletedAt > current.lastCompletedAt)) current.lastCompletedAt = workout.lastCompletedAt
    stats.set(workout.studentId, current)
  }
  return stats
}

/**
 * Janela dos indicadores de acompanhamento do personal (v0.1.9): "sem conclusão nos últimos 14 dias".
 * Informativo: não indica motivo (férias, lesão, outro personal...).
 */
export const RECENT_DAYS = 14

export function withoutRecentCompletion(lastCompletedAt: string | null, now = Date.now()) {
  return !lastCompletedAt || now - new Date(lastCompletedAt).getTime() > RECENT_DAYS * 86_400_000
}

// ---------------------------------------------------------------- aluno

export function listMyWorkouts() {
  return listArray<WorkoutSummary>('/me/workouts')
}

export function getMyWorkout(id: number | string) {
  return apiRequest<WorkoutDetail>(`/me/workouts/${id}`)
}

const pendingKey = (workoutId: number | string) => `stepup.pendingCompletion.${workoutId}`

function pendingCompletionKey(workoutId: number | string) {
  try {
    const stored = sessionStorage.getItem(pendingKey(workoutId))
    if (stored) return stored
    const created = crypto.randomUUID()
    sessionStorage.setItem(pendingKey(workoutId), created)
    return created
  } catch {
    return crypto.randomUUID()
  }
}

/**
 * Contrato de idempotência (backend/docs/CONTRATO-API.md): a mesma chave é reenviada em qualquer
 * repetição desta tentativa (duplo clique, retry, recarregar a página) e descartada após o sucesso.
 * replayed = a API reconheceu a chave e devolveu a conclusão original (não criou outra).
 */
// ---------------------------------------------------------------- execução por exercício (v0.1.8)

export interface ExecutionItem {
  position: number
  exerciseId: number
  name: string
  muscleGroup: string | null
  prescribedSets: number
  prescribedReps: number
  prescribedRest: number | null
  done: boolean
  performedReps: number[] | null
  note: string | null
  completedAt: string | null
}

export interface Execution {
  id: number
  workoutId: number
  status: 'IN_PROGRESS' | 'COMPLETED'
  startedAt: string
  completedAt: string | null
  sessionId: number | null
  doneCount: number
  total: number
  exercises: ExecutionItem[]
}

/** Execução em andamento, ou null se o treino ainda não foi iniciado (API responde 204). */
export async function getExecution(workoutId: number | string): Promise<Execution | null> {
  return (await apiRequest<Execution | undefined>(`/me/workouts/${workoutId}/execution`)) ?? null
}

/** Inicia ou retoma (a API devolve a execução em andamento, se houver). */
export const startExecution = (workoutId: number | string) =>
  apiRequest<Execution>(`/me/workouts/${workoutId}/execution`, { method: 'POST' })

/** Registro explícito de um exercício: repetições de cada série feita. */
export const recordExercise = (workoutId: number | string, position: number, reps: number[], note?: string) =>
  apiRequest<Execution>(`/me/workouts/${workoutId}/execution/exercises/${position}`, { method: 'PUT', body: { reps, note: note || undefined } })

export const undoExercise = (workoutId: number | string, position: number) =>
  apiRequest<Execution>(`/me/workouts/${workoutId}/execution/exercises/${position}`, { method: 'DELETE' })

/** Finaliza com a mesma idempotência da conclusão: a chave pendente sobrevive a retry/recarga até o sucesso. */
export async function finishExecution(workoutId: number | string): Promise<{ execution: Execution; replayed: boolean }> {
  const key = pendingCompletionKey(workoutId)
  const response = await apiFetch(`/me/workouts/${workoutId}/execution/finish`, { method: 'POST', headers: { 'Idempotency-Key': key } })
  const execution = await response.json() as Execution
  try { sessionStorage.removeItem(pendingKey(workoutId)) } catch { /* sem storage */ }
  return { execution, replayed: response.headers.get('Idempotent-Replayed') === 'true' }
}

/** Personal: conclusões detalhadas de um treino (mais recentes primeiro). */
export const listWorkoutExecutions = (workoutId: number | string) =>
  listArray<Execution>(`/workouts/${workoutId}/executions`)

export async function completeWorkout(workoutId: number | string): Promise<{ session: WorkoutSession; replayed: boolean }> {
  const key = pendingCompletionKey(workoutId)
  const response = await apiFetch(`/me/workouts/${workoutId}/sessions`, { method: 'POST', headers: { 'Idempotency-Key': key } })
  const session = await response.json() as WorkoutSession
  try { sessionStorage.removeItem(pendingKey(workoutId)) } catch { /* sem storage */ }
  return { session, replayed: response.headers.get('Idempotent-Replayed') === 'true' }
}

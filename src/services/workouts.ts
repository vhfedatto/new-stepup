import { ApiError, apiFetch, apiRequest } from './api'

/** v0.1.2: PRESCRIBED = criado por um personal; INDEPENDENT = criado pelo próprio aluno. */
export type WorkoutOrigin = 'PRESCRIBED' | 'INDEPENDENT'
export type LoadUnit = 'KG' | 'LB'
export type ExerciseSource = 'CATALOG' | 'CUSTOM' | 'PROFESSIONAL'

export interface WorkoutSummary {
  id: number
  name: string
  active: boolean
  /**
   * Nas rotas do personal (sempre prescrito) vêm preenchidos. Nas rotas do aluno, um treino independente
   * (v0.1.2) vem com null: as telas do aluno não usam estes campos.
   */
  studentId: number
  studentName: string
  createdAt: string
  completionCount: number
  lastCompletedAt: string | null
  /** v0.1.9: execução iniciada e não finalizada (null/ausente = nenhuma). Vem da API, junto da lista. */
  inProgress?: { startedAt: string; doneCount: number; total: number } | null
  /** v0.1.2 (ausentes em respostas antigas). */
  origin?: WorkoutOrigin
  authorName?: string | null
  linkActive?: boolean
}

export interface WorkoutItem {
  position: number
  exerciseId: number
  name: string
  muscleGroup: string | null
  sets: number
  repetitions: number
  restSeconds: number | null
  /** v0.1.2: carga planejada (opcional), observação e metadados do exercício. */
  load?: number | null
  loadUnit?: LoadUnit | null
  notes?: string | null
  equipment?: string | null
  source?: ExerciseSource
  exerciseActive?: boolean
}

/** O que o aluno pode fazer com o treino (só na visão do aluno). */
export type WorkoutAccess = { editable: boolean; executable: boolean; linkActive: boolean }

export interface WorkoutDetail {
  id: number
  name: string
  active: boolean
  /** Ver WorkoutSummary: null só em treino independente, na visão do aluno (que não usa estes campos). */
  studentId: number
  studentName: string
  createdAt: string
  exercises: WorkoutItem[]
  origin?: WorkoutOrigin
  description?: string | null
  authorName?: string | null
  copiedFromWorkoutId?: number | null
  updatedAt?: string | null
  access?: WorkoutAccess | null
}

export interface WorkoutSession {
  id: number
  workoutId: number
  completedAt: string
}

/** A ordem do array define a ordem de execução no treino. */
export type WorkoutItemInput = {
  exerciseId: number
  sets: number
  repetitions: number
  restSeconds?: number
  load?: number
  loadUnit?: LoadUnit
  notes?: string
}

export type WorkoutInput = {
  studentId: number
  name: string
  description?: string
  exercises: WorkoutItemInput[]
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

/** active (padrão): próprios + prescritos de vínculos ativos; archived: próprios arquivados; former: de vínculos encerrados. */
export type MyWorkoutStatus = 'active' | 'archived' | 'former'

export function listMyWorkouts(status: MyWorkoutStatus = 'active') {
  return listArray<WorkoutSummary>(status === 'active' ? '/me/workouts' : `/me/workouts?status=${status}`)
}

export function getMyWorkout(id: number | string) {
  return apiRequest<WorkoutDetail>(`/me/workouts/${id}`)
}

/** v0.1.2 — treino próprio do aluno (titular e autor). */
export type MyWorkoutInput = { name: string; description?: string; exercises: WorkoutItemInput[] }

export const createMyWorkout = (data: MyWorkoutInput) => apiRequest<WorkoutDetail>('/me/workouts', { method: 'POST', body: data })
export const updateMyWorkout = (id: number | string, data: MyWorkoutInput) =>
  apiRequest<WorkoutDetail>(`/me/workouts/${id}`, { method: 'PUT', body: data })
/** Cópia independente (também de treino prescrito). O original não muda. */
export const duplicateMyWorkout = (id: number | string, name?: string) =>
  apiRequest<WorkoutDetail>(`/me/workouts/${id}/duplicate`, { method: 'POST', body: name ? { name } : undefined })
export const archiveMyWorkout = (id: number | string) => apiRequest<void>(`/me/workouts/${id}/archive`, { method: 'POST' })
export const restoreMyWorkout = (id: number | string) => apiRequest<WorkoutDetail>(`/me/workouts/${id}/restore`, { method: 'POST' })
/** Exclusão física: só sem nenhum registro de execução (a API responde 409 caso contrário). */
export const deleteMyWorkout = (id: number | string) => apiRequest<void>(`/me/workouts/${id}`, { method: 'DELETE' })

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

/** null = carga não informada; NONE = sem carga adicional; WEIGHT = carga registrada. */
export type LoadType = 'NONE' | 'WEIGHT'

export interface SetView {
  setNumber: number
  plannedReps: number | null
  reps: number
  loadType: LoadType | null
  load: number | null
  unit: LoadUnit | null
  loadKg: number | null
  rpe: number | null
  rir: number | null
  /** V14 — tempo cronometrado pelo Workout Player (s); null/ausente = série não cronometrada. */
  durationSeconds?: number | null
}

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
  /** v0.1.2 */
  skipped?: boolean
  equipment?: string | null
  prescribedLoad?: number | null
  prescribedLoadUnit?: LoadUnit | null
  prescribedNotes?: string | null
  sets?: SetView[]
}

export interface Execution {
  id: number
  workoutId: number
  status: 'IN_PROGRESS' | 'COMPLETED' | 'CANCELLED'
  startedAt: string
  completedAt: string | null
  sessionId: number | null
  doneCount: number
  total: number
  exercises: ExecutionItem[]
  workoutName?: string
  origin?: WorkoutOrigin
  cancelledAt?: string | null
  updatedAt?: string | null
  skippedCount?: number
  snapshotBackfilled?: boolean
}

/**
 * Uma série: só reps é obrigatório. Carga ausente = não informada (nunca vira zero).
 * durationSeconds (V14): tempo medido pelo cronômetro do player; só vale em saveSet (ausente = mantém/não cronometrada).
 */
export type SetInput = { reps: number; loadType?: LoadType; load?: number; unit?: LoadUnit; rpe?: number; rir?: number; durationSeconds?: number }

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

/** v0.1.2 — registra o exercício inteiro com as séries (cargas, RPE, RIR) e o marca como feito. */
export const recordExerciseSets = (workoutId: number | string, position: number, sets: SetInput[], note?: string) =>
  apiRequest<Execution>(`/me/workouts/${workoutId}/execution/exercises/${position}`, { method: 'PUT', body: { sets, note: note || undefined } })

/** v0.1.2 — salva UMA série no servidor (progressivo: sobrevive a recarregar/trocar de aparelho). */
export const saveSet = (workoutId: number | string, position: number, setNumber: number, set: SetInput) =>
  apiRequest<Execution>(`/me/workouts/${workoutId}/execution/exercises/${position}/sets/${setNumber}`, { method: 'PUT', body: set })

export const deleteSet = (workoutId: number | string, position: number, setNumber: number) =>
  apiRequest<Execution>(`/me/workouts/${workoutId}/execution/exercises/${position}/sets/${setNumber}`, { method: 'DELETE' })

export const completeExerciseSets = (workoutId: number | string, position: number, note?: string) =>
  apiRequest<Execution>(`/me/workouts/${workoutId}/execution/exercises/${position}/complete`, { method: 'POST', body: { note: note || undefined } })

export const skipExercise = (workoutId: number | string, position: number) =>
  apiRequest<Execution>(`/me/workouts/${workoutId}/execution/exercises/${position}/skip`, { method: 'POST' })

/** Descarta a execução em andamento (fica registrada como cancelada; nenhuma conclusão é criada). */
export const cancelExecution = (workoutId: number | string) =>
  apiRequest<Execution>(`/me/workouts/${workoutId}/execution/cancel`, { method: 'POST' })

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

/** v0.1.2 — personal: treinos próprios do aluno, só se ele compartilhou (somente leitura). */
export const listSharedIndependentWorkouts = (linkId: number | string) =>
  apiRequest<{ shared: boolean; workouts: WorkoutSummary[] }>(`/students/${linkId}/independent-workouts`)
export const getSharedIndependentWorkout = (linkId: number | string, workoutId: number | string) =>
  apiRequest<WorkoutDetail>(`/students/${linkId}/independent-workouts/${workoutId}`)

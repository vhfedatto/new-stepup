import { ApiError, apiRequest } from './api'
import { AnamnesisScopes } from './links'

/**
 * Anamnese (v1.2.0 / v0.1.1). Fonte de verdade: API/PostgreSQL. O rascunho fica NO SERVIDOR (retomar em
 * outro aparelho); nada das respostas é guardado no navegador. Esquema v1 — espelha AnamnesisAnswers.java.
 * Peso, altura, nascimento e objetivo NÃO fazem parte da anamnese: vêm da ficha (services/profile).
 */
export type AnamnesisStatus = 'NOT_STARTED' | 'IN_PROGRESS' | 'COMPLETED' | 'UPDATED'
export type AnamnesisStep = 'general' | 'activity' | 'health' | 'nutrition' | 'goals' | 'review'
export type Section = 'GENERAL' | 'ACTIVITY' | 'HEALTH' | 'NUTRITION' | 'GOALS'

export type DailyRoutine = 'MOSTLY_SITTING' | 'MIXED' | 'ON_FEET' | 'PHYSICAL_WORK'
export type ActivityLevel = 'NONE' | 'LIGHT' | 'MODERATE' | 'HIGH'
export type WeeklyFrequency = 'NONE' | 'ONE_TWO' | 'THREE_FOUR' | 'FIVE_PLUS'
export type TrainingExperience = 'BEGINNER' | 'INTERMEDIATE' | 'ADVANCED' | 'RETURNING'
export type Practice = 'WEIGHT_TRAINING' | 'WALKING' | 'RUNNING' | 'CYCLING' | 'SWIMMING' | 'FUNCTIONAL' | 'YOGA_PILATES' | 'DANCE' | 'MARTIAL_ARTS' | 'TEAM_SPORTS' | 'OTHER'
export type DayPeriod = 'MORNING' | 'AFTERNOON' | 'EVENING'
export type YesNo = 'YES' | 'NO' | 'PREFER_NOT_TO_SAY'
export type Meal = 'BREAKFAST' | 'MORNING_SNACK' | 'LUNCH' | 'AFTERNOON_SNACK' | 'DINNER' | 'SUPPER'
export type DietaryRestriction = 'LACTOSE' | 'GLUTEN' | 'VEGETARIAN' | 'VEGAN' | 'FOOD_ALLERGY' | 'RELIGIOUS_OR_CULTURAL' | 'OTHER'
export type WaterIntake = 'LESS_THAN_1L' | 'FROM_1_TO_2L' | 'MORE_THAN_2L' | 'NOT_SURE'

export interface General { dailyRoutine?: DailyRoutine | null; routineNotes?: string | null }
export interface Activity {
  level?: ActivityLevel | null
  weeklyFrequency?: WeeklyFrequency | null
  experience?: TrainingExperience | null
  practices?: Practice[] | null
  otherPractice?: string | null
  availableDays?: number | null
  preferredPeriods?: DayPeriod[] | null
  notes?: string | null
}
export interface Health {
  limitations?: YesNo | null; limitationsDetails?: string | null
  pastInjuries?: YesNo | null; pastInjuriesDetails?: string | null
  professionalRestrictions?: YesNo | null; professionalRestrictionsDetails?: string | null
  exerciseDiscomfort?: YesNo | null; exerciseDiscomfortDetails?: string | null
  otherNotes?: string | null
}
export interface Nutrition {
  mealsPerDay?: number | null
  usualMeals?: Meal[] | null
  mealTimes?: string | null
  preferences?: string | null
  avoidedFoods?: string | null
  restrictions?: DietaryRestriction[] | null
  restrictionsDetails?: string | null
  routine?: string | null
  waterIntake?: WaterIntake | null
  difficulties?: string | null
}
export interface Goals { trainingGoals?: string | null; nutritionGoals?: string | null; challenges?: string | null; expectations?: string | null; notes?: string | null }

export interface Answers {
  general?: General | null
  activity?: Activity | null
  health?: Health | null
  nutrition?: Nutrition | null
  goals?: Goals | null
}

export interface AnamnesisState {
  status: AnamnesisStatus
  /** null = não iniciada. Enviada de volta em cada escrita (concorrência entre aparelhos). */
  version: number | null
  schemaVersion: number
  draft: { step: AnamnesisStep | null; updatedAt: string; answers: Answers } | null
  current: { revisionNumber: number; submittedAt: string; submittedByName: string | null; answers: Answers } | null
  revisionCount: number
  firstCompletedAt: string | null
  createdAt: string | null
  updatedAt: string | null
}

export interface RevisionSummary { revisionNumber: number; submittedAt: string; submittedByName: string | null; changedSections: Section[] }
export interface RevisionDetail extends RevisionSummary { schemaVersion: number; answers: Answers }

/** O que um profissional enxerga: revisão vigente, filtrada pelos escopos (seção fora do escopo = null). */
export interface SharedAnamnesis {
  scopes: AnamnesisScopes
  status: AnamnesisStatus | null
  revisionNumber: number | null
  submittedAt: string | null
  firstCompletedAt: string | null
  general: General | null
  activity: Activity | null
  health: Health | null
  nutrition: Nutrition | null
  goals: Goals | null
}

/** 409 com este código: outro aparelho/aba salvou antes. Recarregar e continuar. */
export const VERSION_CONFLICT = 'ANAMNESIS_VERSION_CONFLICT'
export const isVersionConflict = (error: unknown) => error instanceof ApiError && error.status === 409 && error.code === VERSION_CONFLICT

// ---------------------------------------------------------------- API (titular)

export const getMyAnamnesis = () => apiRequest<AnamnesisState>('/me/anamnesis')
export const startMyAnamnesis = () => apiRequest<AnamnesisState>('/me/anamnesis', { method: 'POST' })
export const saveMyDraft = (expectedVersion: number, step: AnamnesisStep, answers: Answers) =>
  apiRequest<AnamnesisState>('/me/anamnesis/draft', { method: 'PUT', body: { expectedVersion, step, answers } })
export const discardMyDraft = (expectedVersion: number) =>
  apiRequest<AnamnesisState>(`/me/anamnesis/draft?expectedVersion=${expectedVersion}`, { method: 'DELETE' })
export const submitMyAnamnesis = (expectedVersion: number, answers: Answers) =>
  apiRequest<AnamnesisState>('/me/anamnesis/submit', { method: 'POST', body: { expectedVersion, answers, acknowledged: true } })
export const listMyRevisions = () => apiRequest<RevisionSummary[]>('/me/anamnesis/revisions')
export const getMyRevision = (number: number) => apiRequest<RevisionDetail>(`/me/anamnesis/revisions/${number}`)
export const eraseMyAnamnesis = () => apiRequest<void>('/me/anamnesis', { method: 'DELETE' })

// ---------------------------------------------------------------- API (profissional)

export const getStudentAnamnesis = (linkId: number | string) => apiRequest<SharedAnamnesis>(`/students/${linkId}/anamnesis`)

// ---------------------------------------------------------------- rótulos (texto curto, acolhedor e sem julgamento)

type Options<T extends string> = { value: T; label: string; hint?: string }[]

export const STATUS_LABEL: Record<AnamnesisStatus, string> = {
  NOT_STARTED: 'Não iniciada',
  IN_PROGRESS: 'Em andamento',
  COMPLETED: 'Concluída',
  UPDATED: 'Atualizada',
}

export const SECTION_LABEL: Record<Section, string> = {
  GENERAL: 'Rotina',
  ACTIVITY: 'Atividade física',
  HEALTH: 'Saúde e limitações',
  NUTRITION: 'Alimentação',
  GOALS: 'Objetivos',
}

export const DAILY_ROUTINE: Options<DailyRoutine> = [
  { value: 'MOSTLY_SITTING', label: 'Passo a maior parte sentado' },
  { value: 'MIXED', label: 'Alterno entre sentado e em pé' },
  { value: 'ON_FEET', label: 'Fico em pé ou caminho bastante' },
  { value: 'PHYSICAL_WORK', label: 'Meu trabalho exige esforço físico' },
]

export const ACTIVITY_LEVEL: Options<ActivityLevel> = [
  { value: 'NONE', label: 'Não pratico no momento' },
  { value: 'LIGHT', label: 'Pouco ativo' },
  { value: 'MODERATE', label: 'Moderadamente ativo' },
  { value: 'HIGH', label: 'Muito ativo' },
]

export const WEEKLY_FREQUENCY: Options<WeeklyFrequency> = [
  { value: 'NONE', label: 'Nenhuma vez' },
  { value: 'ONE_TWO', label: '1 a 2 vezes' },
  { value: 'THREE_FOUR', label: '3 a 4 vezes' },
  { value: 'FIVE_PLUS', label: '5 ou mais' },
]

export const EXPERIENCE: Options<TrainingExperience> = [
  { value: 'BEGINNER', label: 'Começando agora', hint: 'menos de 6 meses' },
  { value: 'INTERMEDIATE', label: 'Já treino', hint: '6 meses a 2 anos' },
  { value: 'ADVANCED', label: 'Treino há bastante tempo', hint: 'mais de 2 anos' },
  { value: 'RETURNING', label: 'Voltando depois de uma pausa' },
]

export const PRACTICES: Options<Practice> = [
  { value: 'WEIGHT_TRAINING', label: 'Musculação' },
  { value: 'WALKING', label: 'Caminhada' },
  { value: 'RUNNING', label: 'Corrida' },
  { value: 'CYCLING', label: 'Bicicleta' },
  { value: 'SWIMMING', label: 'Natação' },
  { value: 'FUNCTIONAL', label: 'Funcional' },
  { value: 'YOGA_PILATES', label: 'Yoga / Pilates' },
  { value: 'DANCE', label: 'Dança' },
  { value: 'MARTIAL_ARTS', label: 'Lutas' },
  { value: 'TEAM_SPORTS', label: 'Esportes coletivos' },
  { value: 'OTHER', label: 'Outra' },
]

export const PERIODS: Options<DayPeriod> = [
  { value: 'MORNING', label: 'Manhã' },
  { value: 'AFTERNOON', label: 'Tarde' },
  { value: 'EVENING', label: 'Noite' },
]

export const YES_NO: Options<YesNo> = [
  { value: 'NO', label: 'Não' },
  { value: 'YES', label: 'Sim' },
  { value: 'PREFER_NOT_TO_SAY', label: 'Prefiro não informar' },
]

export const MEALS: Options<Meal> = [
  { value: 'BREAKFAST', label: 'Café da manhã' },
  { value: 'MORNING_SNACK', label: 'Lanche da manhã' },
  { value: 'LUNCH', label: 'Almoço' },
  { value: 'AFTERNOON_SNACK', label: 'Lanche da tarde' },
  { value: 'DINNER', label: 'Jantar' },
  { value: 'SUPPER', label: 'Ceia' },
]

export const RESTRICTIONS: Options<DietaryRestriction> = [
  { value: 'LACTOSE', label: 'Lactose' },
  { value: 'GLUTEN', label: 'Glúten' },
  { value: 'VEGETARIAN', label: 'Vegetariano' },
  { value: 'VEGAN', label: 'Vegano' },
  { value: 'FOOD_ALLERGY', label: 'Alergia alimentar' },
  { value: 'RELIGIOUS_OR_CULTURAL', label: 'Religiosa ou cultural' },
  { value: 'OTHER', label: 'Outra' },
]

export const WATER: Options<WaterIntake> = [
  { value: 'LESS_THAN_1L', label: 'Menos de 1 litro' },
  { value: 'FROM_1_TO_2L', label: '1 a 2 litros' },
  { value: 'MORE_THAN_2L', label: 'Mais de 2 litros' },
  { value: 'NOT_SURE', label: 'Não sei dizer' },
]

export function labelOf<T extends string>(options: Options<T>, value: T | null | undefined) {
  return options.find(option => option.value === value)?.label ?? null
}

export function labelsOf<T extends string>(options: Options<T>, values: T[] | null | undefined) {
  return (values ?? []).map(value => labelOf(options, value)).filter(Boolean).join(', ') || null
}

import { apiRequest } from './api'

/** Vinculação por @username (v0.1.8). Divulgação mínima: só nome e @username do outro lado. */
export type Party = { name: string | null; username: string | null }
export type LinkRequestStatus = 'PENDING' | 'ACCEPTED' | 'DECLINED' | 'CANCELLED'

export interface SentRequest { id: number; student: Party; status: LinkRequestStatus; createdAt: string; respondedAt: string | null }
export interface ReceivedRequest { id: number; personal: Party; createdAt: string }
/** v0.1.1 — escopos da anamnese que o aluno concede a um vínculo (todos começam false). */
export type AnamnesisScopes = { activity: boolean; health: boolean; nutrition: boolean }

export interface LinkView {
  id: number
  personal: Party
  origin: 'CREATED' | 'LINKED'
  since: string
  canViewMeasurements: boolean
  canEditMeasurements: boolean
  permissionsUpdatedAt: string | null
  permissionsUpdatedByName: string | null
  anamnesis: AnamnesisScopes
  /** v0.1.2 — dados de treino compartilhados (tudo desligado por padrão, inclusive em vínculos antigos). */
  training?: TrainingScopes
  /** v0.1.2 — versões anteriores da anamnese (só nos escopos já concedidos). */
  anamnesisHistory?: boolean
}

/** independentWorkouts = treinos criados pelo aluno; history = histórico completo; metrics = cargas e métricas esportivas. */
export type TrainingScopes = { independentWorkouts: boolean; history: boolean; metrics: boolean }
export const NO_TRAINING_SCOPES: TrainingScopes = { independentWorkouts: false, history: false, metrics: false }

/** Avisa a navegação (selo de pendências) que algo mudou. */
export const LINKS_CHANGED_EVENT = 'stepup:links-changed'
export const notifyLinksChanged = () => window.dispatchEvent(new Event(LINKS_CHANGED_EVENT))

// ---------------------------------------------------------------- personal
export const requestLink = (username: string) => apiRequest<SentRequest>('/link-requests', { method: 'POST', body: { username } })
export const listSentRequests = () => apiRequest<SentRequest[]>('/link-requests')
export const cancelLinkRequest = (id: number) => apiRequest<SentRequest>(`/link-requests/${id}/cancel`, { method: 'POST' })

// ---------------------------------------------------------------- aluno
export const listReceivedRequests = () => apiRequest<ReceivedRequest[]>('/me/link-requests')
export const acceptLinkRequest = (id: number) => apiRequest<LinkView>(`/me/link-requests/${id}/accept`, { method: 'POST' })
export const declineLinkRequest = (id: number) => apiRequest<void>(`/me/link-requests/${id}/decline`, { method: 'POST' })
export const listMyLinks = () => apiRequest<LinkView[]>('/me/links')
/** anamnesis omitido = escopos da anamnese inalterados. */
export const setLinkPermissions = (id: number, canViewMeasurements: boolean, canEditMeasurements: boolean, anamnesis?: AnamnesisScopes,
  training?: TrainingScopes, anamnesisHistory?: boolean) =>
  apiRequest<LinkView>(`/me/links/${id}/permissions`, { method: 'PUT', body: { canViewMeasurements, canEditMeasurements, anamnesis, training, anamnesisHistory } })
/** v0.1.2 — o aluno encerra o vínculo: permissões revogadas na hora; histórico e autoria preservados. */
export const endLink = (id: number) => apiRequest<void>(`/me/links/${id}/end`, { method: 'POST' })

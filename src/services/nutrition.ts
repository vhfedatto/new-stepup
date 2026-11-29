import { AnamnesisStatus, SharedAnamnesis } from './anamnesis'
import { apiRequest } from './api'
import { AnamnesisScopes, Party, SentRequest } from './links'
import { Profile } from './profile'

/**
 * Área de Nutrição (v1.2.0 / v0.1.1). Mesmo fluxo de vínculo por @username do treino, com finalidade própria.
 * O registro profissional é AUTODECLARADO: registrationVerified é sempre false (sem verificação oficial).
 */
export interface Professional { name: string | null; username: string | null; councilRegistration: string | null; registrationVerified: boolean }
export interface NutritionPermissions { canViewMeasurements: boolean; anamnesis: AnamnesisScopes }

export interface ReceivedNutritionRequest { id: number; nutritionist: Professional; createdAt: string }
export interface NutritionLink {
  id: number
  nutritionist: Professional
  since: string
  permissions: NutritionPermissions
  permissionsUpdatedAt: string | null
  permissionsUpdatedByName: string | null
}

/** anamnesisStatus = null quando o aluno não concedeu nenhum escopo da anamnese. */
export interface Client { id: number; student: Party; since: string; permissions: NutritionPermissions; anamnesisStatus: AnamnesisStatus | null }
/** profile = null sem a permissão de ver medidas. */
export interface ClientDetail { client: Client; profile: Profile | null }

export interface NutritionistProfile {
  userId: number
  name: string
  username: string
  councilRegistration: string | null
  registrationVerified: boolean
  about: string | null
  updatedAt: string | null
}

// ---------------------------------------------------------------- nutricionista
export const getNutritionistProfile = () => apiRequest<NutritionistProfile>('/nutrition/profile')
export const updateNutritionistProfile = (data: { councilRegistration: string | null; about: string | null }) =>
  apiRequest<NutritionistProfile>('/nutrition/profile', { method: 'PUT', body: data })
export const requestNutritionLink = (username: string) => apiRequest<SentRequest>('/nutrition/link-requests', { method: 'POST', body: { username } })
export const listNutritionSentRequests = () => apiRequest<SentRequest[]>('/nutrition/link-requests')
export const cancelNutritionRequest = (id: number) => apiRequest<SentRequest>(`/nutrition/link-requests/${id}/cancel`, { method: 'POST' })
export const listClients = () => apiRequest<Client[]>('/nutrition/clients')
export const getClient = (id: number | string) => apiRequest<ClientDetail>(`/nutrition/clients/${id}`)
export const getClientAnamnesis = (id: number | string) => apiRequest<SharedAnamnesis>(`/nutrition/clients/${id}/anamnesis`)
export const endClient = (id: number | string) => apiRequest<void>(`/nutrition/clients/${id}/end`, { method: 'POST' })

// ---------------------------------------------------------------- aluno
export const listNutritionInvites = () => apiRequest<ReceivedNutritionRequest[]>('/me/nutrition/link-requests')
export const acceptNutritionInvite = (id: number) => apiRequest<NutritionLink>(`/me/nutrition/link-requests/${id}/accept`, { method: 'POST' })
export const declineNutritionInvite = (id: number) => apiRequest<void>(`/me/nutrition/link-requests/${id}/decline`, { method: 'POST' })
export const listMyNutritionLinks = () => apiRequest<NutritionLink[]>('/me/nutrition/links')
export const setNutritionPermissions = (id: number, permissions: NutritionPermissions) =>
  apiRequest<NutritionLink>(`/me/nutrition/links/${id}/permissions`, { method: 'PUT', body: permissions })
export const revokeNutritionLink = (id: number) => apiRequest<void>(`/me/nutrition/links/${id}/revoke`, { method: 'POST' })

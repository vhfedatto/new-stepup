import { apiRequest } from './api'
import { getSession, Role, saveSession } from './session'

/** v1.1.1 — "Meu perfil" (qualquer papel). Fonte de verdade: API (tabela users). */
export interface Account {
  id: number
  name: string
  email: string
  username: string
  role: Role
  createdAt: string
  /** Só para o personal: contagens reais (mesmas regras das listas). */
  summary: { activeStudents: number; activeWorkouts: number } | null
}

export type AccountInput = { name: string; username: string }

/** Mantém o nome/@ exibidos na navegação em dia com a conta (a sessão guarda só a identidade). */
function syncSession(account: Account) {
  const session = getSession()
  if (session && session.user.id === account.id) {
    saveSession({ ...session, user: { ...session.user, name: account.name, username: account.username } })
    window.dispatchEvent(new Event(ACCOUNT_CHANGED_EVENT))
  }
}

export const ACCOUNT_CHANGED_EVENT = 'stepup:account-changed'

export const getAccount = () => apiRequest<Account>('/account')

export async function updateAccount(data: AccountInput) {
  const account = await apiRequest<Account>('/account', { method: 'PUT', body: data })
  syncSession(account)
  return account
}

/** Rota de "Meu perfil" de cada papel. */
export function profilePathFor(role: Role | undefined) {
  if (role === 'STUDENT') return '/my-profile'
  if (role === 'NUTRITIONIST') return '/nutrition/profile'
  return '/profile'
}

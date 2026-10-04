import { apiRequest } from './api'
import { AuthSession, clearSession, saveSession } from './session'

export type { AuthSession } from './session'
export { getSession } from './session'

/** Contas do seed de desenvolvimento (profile dev do backend). Só aparecem no `npm run dev`. */
export const developmentAccounts = import.meta.env.DEV
  ? [
      { label: 'Personal', email: 'personal@stepup.dev', password: 'stepup123' },
      { label: 'Aluno', email: 'aluno@stepup.dev', password: 'stepup123' },
    ]
  : []

export async function login(email: string, password: string): Promise<AuthSession> {
  const session = await apiRequest<AuthSession>('/auth/login', {
    method: 'POST',
    body: { email: email.trim(), password },
    auth: false,
  })
  saveSession(session)
  return session
}

export function logout() {
  clearSession()
}

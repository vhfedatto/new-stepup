export type Role = 'PERSONAL' | 'STUDENT'
export type SessionUser = { id: number; name: string; email: string; username?: string; role: Role }
export type AuthSession = { token: string; expiresAt: string; user: SessionUser }

const SESSION_KEY = 'stepup.session'

function readStorage(): string | null {
  try { return localStorage.getItem(SESSION_KEY) } catch { return null }
}

/** Sessão salva, se ainda válida. Token expirado é descartado aqui mesmo. */
export function getSession(): AuthSession | null {
  const stored = readStorage()
  if (!stored) return null
  try {
    const session = JSON.parse(stored) as AuthSession
    if (!session?.token || !session.user?.role || new Date(session.expiresAt).getTime() <= Date.now()) {
      clearSession()
      return null
    }
    return session
  } catch {
    clearSession()
    return null
  }
}

export function saveSession(session: AuthSession) {
  try { localStorage.setItem(SESSION_KEY, JSON.stringify(session)) } catch { /* modo privado: sessão só em memória não é suportada */ }
}

export function clearSession() {
  try { localStorage.removeItem(SESSION_KEY) } catch { /* nada a limpar */ }
}

/** Página inicial de cada papel. */
export function homePathFor(role: Role) {
  return role === 'STUDENT' ? '/my-workouts' : '/dashboard'
}

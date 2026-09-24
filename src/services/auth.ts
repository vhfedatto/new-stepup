export type AuthSession = { email: string }
const SESSION_KEY = 'stepup.session'
const MOCK_EMAIL = 'personal@stepup.com'
const MOCK_PASSWORD = 'stepup123'
export const developmentCredentials = { email: MOCK_EMAIL, password: MOCK_PASSWORD }
export async function login(email: string, password: string): Promise<AuthSession> { await new Promise((resolve) => setTimeout(resolve, 650)); if (email.trim().toLowerCase() !== MOCK_EMAIL || password !== MOCK_PASSWORD) throw new Error('E-mail ou senha inválidos.'); const session = { email: MOCK_EMAIL }; localStorage.setItem(SESSION_KEY, JSON.stringify(session)); return session }
export function getSession(): AuthSession | null { const stored = localStorage.getItem(SESSION_KEY); if (!stored) return null; try { const session = JSON.parse(stored) as AuthSession; return session?.email ? session : null } catch { localStorage.removeItem(SESSION_KEY); return null } }
export function logout() { localStorage.removeItem(SESSION_KEY) }

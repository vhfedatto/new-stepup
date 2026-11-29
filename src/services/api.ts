import { clearSession, getSession } from './session'

const API_URL = (import.meta.env.VITE_API_URL as string | undefined) ?? 'http://localhost:8080'
export const apiConfig = { baseUrl: API_URL.replace(/\/$/, '') }

/** Evento disparado quando a API recusa o token (expirado, inválido ou usuário desativado). */
export const UNAUTHORIZED_EVENT = 'stepup:unauthorized'

/** Erro no formato padrão da API: { status, message, fieldErrors }. status 0 = falha de rede. */
export class ApiError extends Error {
  /** v1.1.1: code + payload completo para conflitos que o front trata (ex.: SAME_DAY_MEASUREMENT). */
  constructor(public status: number, message: string, public fieldErrors: Record<string, string> = {}, public code?: string, public payload?: unknown) {
    super(message)
    this.name = 'ApiError'
  }
}

function isJsonObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

type RequestOptions = {
  method?: 'GET' | 'POST' | 'PUT' | 'DELETE'
  body?: unknown
  headers?: Record<string, string>
  /** false só para o login. */
  auth?: boolean
}

const FALLBACK_MESSAGES: Record<number, string> = {
  0: 'Não foi possível conectar ao servidor. Verifique sua conexão e tente novamente.',
  401: 'Sua sessão expirou. Entre novamente.',
  403: 'Você não tem acesso a esta área.',
  404: 'Registro não encontrado. Ele pode ter sido removido.',
  409: 'Já existe um registro com esses dados.',
}

/** Chamada crua: devolve a Response para quem precisa de status/headers (ex.: conclusão). */
export async function apiFetch(path: string, { method = 'GET', body, headers = {}, auth = true }: RequestOptions = {}): Promise<Response> {
  const finalHeaders: Record<string, string> = { Accept: 'application/json', ...headers }
  if (body !== undefined) finalHeaders['Content-Type'] = 'application/json'
  if (auth) {
    const session = getSession()
    if (session) finalHeaders.Authorization = `Bearer ${session.token}`
  }

  let response: Response
  try {
    response = await fetch(`${apiConfig.baseUrl}${path}`, { method, headers: finalHeaders, body: body === undefined ? undefined : JSON.stringify(body) })
  } catch {
    throw new ApiError(0, FALLBACK_MESSAGES[0])
  }

  if (response.ok) return response

  const payload = await response.json().catch(() => null) as { message?: string; fieldErrors?: Record<string, string>; code?: string } | null
  if (response.status === 401 && auth) {
    clearSession()
    window.dispatchEvent(new Event(UNAUTHORIZED_EVENT))
  }
  const fieldErrors = payload?.fieldErrors ?? {}
  throw new ApiError(response.status, friendlyMessage(response.status, payload?.message, Object.keys(fieldErrors).length > 0, auth), fieldErrors, payload?.code, payload)
}

/**
 * Mensagens curtas e humanas por tipo de falha. Textos da API só aparecem quando já são escritos
 * para o usuário (conflitos de cadastro); detalhes técnicos (ids, nomes de parâmetros) ficam de fora.
 */
function friendlyMessage(status: number, apiMessage: string | undefined, hasFieldErrors: boolean, auth: boolean) {
  if (status >= 500) return 'Ocorreu um erro no servidor. Tente novamente em instantes.'
  if (status === 400) return hasFieldErrors ? 'Revise os campos destacados.' : 'Os dados enviados não são válidos. Revise e tente novamente.'
  if (status === 401) return auth ? FALLBACK_MESSAGES[401] : 'E-mail ou senha incorretos.'
  if (status === 409) return apiMessage || FALLBACK_MESSAGES[409]
  return FALLBACK_MESSAGES[status] || 'Não foi possível concluir a operação. Tente novamente.'
}

/** Chamada JSON comum. 204 devolve undefined. */
export async function apiRequest<T>(path: string, options?: RequestOptions): Promise<T> {
  const response = await apiFetch(path, options)
  if (response.status === 204) return undefined as T
  let payload: unknown
  try {
    payload = await response.json()
  } catch {
    throw new ApiError(0, 'O servidor devolveu uma resposta inválida. Tente novamente.')
  }
  if (payload === null || (!isJsonObject(payload) && !Array.isArray(payload))) {
    throw new ApiError(0, 'O servidor devolveu uma resposta inválida. Tente novamente.')
  }
  return payload as T
}

/** Mensagem amigável para qualquer erro capturado. */
export function errorMessage(error: unknown, fallback = 'Não foi possível concluir a operação. Tente novamente.') {
  return error instanceof Error && error.message ? error.message : fallback
}

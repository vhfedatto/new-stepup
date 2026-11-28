import { getSession } from './session'

/**
 * Favoritos de exercícios só neste navegador, isolados pelo id do usuário autenticado
 * (chave stepup.favorites.v1.<userId>). Não vão para a API e não afetam treinos.
 */
function key() {
  const userId = getSession()?.user.id
  return userId ? `stepup.favorites.v1.${userId}` : null
}

export function favoritesAvailable() {
  return key() !== null
}

export function getFavorites(): Set<number> {
  const k = key()
  if (!k) return new Set()
  try {
    const parsed = JSON.parse(localStorage.getItem(k) ?? '[]')
    return new Set(Array.isArray(parsed) ? parsed.filter((value): value is number => typeof value === 'number') : [])
  } catch {
    return new Set()
  }
}

export function saveFavorites(ids: Set<number>) {
  const k = key()
  if (!k) return
  try { localStorage.setItem(k, JSON.stringify([...ids])) } catch { /* modo privado */ }
}

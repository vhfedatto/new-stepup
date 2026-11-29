import { useEffect, useSyncExternalStore } from 'react'
import { LINKS_CHANGED_EVENT, listReceivedRequests } from '../services/links'
import { listNutritionInvites } from '../services/nutrition'
import { getSession } from '../services/session'

/**
 * Selo de convites pendentes no item "Perfil" do aluno (notificação dentro do app, sem push/e-mail).
 * Um único contador compartilhado pela barra lateral e pela navegação inferior; a fonte é sempre a API.
 */
let pending = 0
const listeners = new Set<() => void>()
let inFlight: Promise<void> | null = null

function refresh() {
  if (getSession()?.user.role !== 'STUDENT') return
  // v0.1.1: convites de personais e de nutricionistas (mesma notificação dentro do app).
  inFlight ??= Promise.all([listReceivedRequests(), listNutritionInvites()])
    .then(([training, nutrition]) => { pending = training.length + nutrition.length; listeners.forEach(listener => listener()) })
    .catch(() => undefined)
    .finally(() => { inFlight = null })
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

/** Monta uma vez no layout: atualiza ao entrar, ao voltar para a aba e quando um convite é respondido. */
export function useNavBadgeSync(role: string | undefined) {
  useEffect(() => {
    if (role !== 'STUDENT') { pending = 0; return }
    refresh()
    const onVisible = () => { if (document.visibilityState === 'visible') refresh() }
    window.addEventListener(LINKS_CHANGED_EVENT, refresh)
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      window.removeEventListener(LINKS_CHANGED_EVENT, refresh)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [role])
}

export function usePendingLinkRequests() {
  return useSyncExternalStore(subscribe, () => pending)
}

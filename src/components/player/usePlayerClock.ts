import { useCallback, useEffect, useState } from 'react'
import { IDLE, isTicking, parseState, PlayerState, storageKey } from '../../services/playerClock'

function write(state: PlayerState) {
  try { localStorage.setItem(storageKey(state.executionId), JSON.stringify(state)) } catch { /* sem storage: vale só enquanto a tela estiver aberta */ }
}

/** Remove o estado transitório de uma execução (ao finalizar/descartar). */
export function clearPlayerState(executionId: number) {
  try { localStorage.removeItem(storageKey(executionId)) } catch { /* nada a limpar */ }
}

/**
 * Estado transitório do player (exercício em exibição + cronômetro/descanso), por execução, no localStorage:
 * sobrevive a refresh, troca de aba e saída/retorno. `now` só é atualizado enquanto algo conta; os valores
 * exibidos são sempre calculados a partir dos timestamps (ver services/playerClock.ts).
 */
export function usePlayerClock(executionId: number | null) {
  const [state, setState] = useState<PlayerState | null>(null)
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    if (executionId === null) { setState(null); return }
    let raw: string | null = null
    try { raw = localStorage.getItem(storageKey(executionId)) } catch { /* sem storage */ }
    setState(parseState(raw, executionId, Date.now()))
    setNow(Date.now())
  }, [executionId])

  useEffect(() => { if (state) write(state) }, [state])

  const ticking = state ? isTicking(state.activity, now) : false
  useEffect(() => {
    if (!ticking) return
    // O intervalo só pede repintura; o valor vem do relógio. Voltar de segundo plano recalcula na hora.
    const tick = () => setNow(Date.now())
    tick()
    const id = window.setInterval(tick, 250)
    document.addEventListener('visibilitychange', tick)
    window.addEventListener('focus', tick)
    return () => {
      window.clearInterval(id)
      document.removeEventListener('visibilitychange', tick)
      window.removeEventListener('focus', tick)
    }
  }, [ticking, state?.activity])

  /** Aplica uma transição (recebe o instante atual para calcular pausas/retomadas). */
  const update = useCallback((change: (current: PlayerState, at: number) => Partial<PlayerState>) => {
    const at = Date.now()
    setNow(at)
    setState(current => current ? { ...current, ...change(current, at), touchedAt: at } : current)
  }, [])

  const reset = useCallback(() => update(() => ({ activity: IDLE })), [update])

  return { state, now, update, reset }
}

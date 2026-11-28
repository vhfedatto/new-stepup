import { ArrowCounterClockwise, Pause, Play, SkipForward, Timer, X } from '@phosphor-icons/react'
import { CSSProperties, useCallback, useEffect, useState } from 'react'
import { formatRestShort } from '../utils/format'

/**
 * Temporizador de descanso (v0.1.9): puramente visual e opcional. Não grava nada no servidor, não conclui
 * exercício e não bloqueia nenhuma ação. O tempo restante sai do RELÓGIO (fim previsto − agora), não de
 * decrementos de intervalo: aba em segundo plano ou tela bloqueada não atrasam a contagem.
 *
 * Fica no sessionStorage da aba, por treino: sair da tela e voltar mostra o mesmo descanso (que continuou
 * contando pelo relógio) ou "Descanso encerrado". Fechar a aba descarta. Não é dado de negócio.
 */
type RestState =
  | { status: 'idle' }
  | { status: 'running'; duration: number; endsAt: number }
  | { status: 'paused'; duration: number; remaining: number }
  | { status: 'done'; duration: number }

const storageKey = (workoutId: string) => `stepup.rest.${workoutId}`

function read(workoutId: string): RestState {
  try {
    const raw = sessionStorage.getItem(storageKey(workoutId))
    if (!raw) return { status: 'idle' }
    const value = JSON.parse(raw) as RestState
    if (value.status === 'running' && value.endsAt <= Date.now()) return { status: 'done', duration: value.duration }
    return value
  } catch {
    return { status: 'idle' }
  }
}

function write(workoutId: string, state: RestState) {
  try {
    if (state.status === 'idle') sessionStorage.removeItem(storageKey(workoutId))
    else sessionStorage.setItem(storageKey(workoutId), JSON.stringify(state))
  } catch { /* sem storage: o temporizador funciona só enquanto a tela estiver aberta */ }
}

export function useRestTimer(workoutId: string) {
  const [state, setState] = useState<RestState>(() => read(workoutId))
  const [now, setNow] = useState(() => Date.now())

  const update = useCallback((next: RestState) => { setState(next); write(workoutId, next) }, [workoutId])

  useEffect(() => { setState(read(workoutId)) }, [workoutId])

  useEffect(() => {
    if (state.status !== 'running') return
    const tick = () => {
      const current = Date.now()
      setNow(current)
      if (current >= state.endsAt) update({ status: 'done', duration: state.duration })
    }
    tick()
    const id = window.setInterval(tick, 250)
    // Voltando de segundo plano: recalcula na hora (o intervalo pode ter sido suspenso).
    document.addEventListener('visibilitychange', tick)
    return () => { window.clearInterval(id); document.removeEventListener('visibilitychange', tick) }
  }, [state, update])

  const remainingMs = state.status === 'running' ? Math.max(0, state.endsAt - now)
    : state.status === 'paused' ? state.remaining
    : state.status === 'done' ? 0 : 0

  return {
    state,
    remainingMs,
    start: (seconds: number) => update({ status: 'running', duration: seconds * 1000, endsAt: Date.now() + seconds * 1000 }),
    pause: () => { if (state.status === 'running') update({ status: 'paused', duration: state.duration, remaining: Math.max(0, state.endsAt - Date.now()) }) },
    resume: () => { if (state.status === 'paused') update({ status: 'running', duration: state.duration, endsAt: Date.now() + state.remaining }) },
    restart: () => { if (state.status !== 'idle') update({ status: 'running', duration: state.duration, endsAt: Date.now() + state.duration }) },
    skip: () => update({ status: 'idle' }),
  }
}

export type RestTimerApi = ReturnType<typeof useRestTimer>

const clock = (ms: number) => {
  const total = Math.ceil(ms / 1000)
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`
}

const spoken = (seconds: number) => seconds < 60 ? `${seconds} segundos` : `${Math.floor(seconds / 60)} minuto${seconds >= 120 ? 's' : ''}${seconds % 60 ? ` e ${seconds % 60} segundos` : ''}`

const PRESETS = [30, 60, 90]

type Props = {
  timer: RestTimerApi
  /** Descanso prescrito do exercício em foco (null = livre: o aluno escolhe um tempo, se quiser). */
  suggested: number | null
  /** Esconde a sugestão (ex.: treino ainda não iniciado / finalizado); um descanso ativo continua visível. */
  showSuggestion: boolean
}

/** Barra do descanso: sugestão → contando (pausar/reiniciar/pular) → encerrado. */
export default function RestTimer({ timer, suggested, showSuggestion }: Props) {
  const { state, remainingMs } = timer
  const [announce, setAnnounce] = useState('')

  useEffect(() => {
    if (state.status === 'done') setAnnounce('Descanso encerrado.')
    else if (state.status === 'running') setAnnounce('')
  }, [state.status])

  const live = <span className="visually-hidden" aria-live="assertive">{announce}</span>

  if (state.status === 'idle') {
    if (!showSuggestion) return live
    return <div className="rest-timer" data-state="idle">
      {live}
      <span className="rest-icon" aria-hidden="true"><Timer size={18} weight="bold" /></span>
      {suggested
        ? <>
            <span className="rest-copy"><strong>Descanso</strong><small>{formatRestShort(suggested)} prescrito · opcional</small></span>
            <button className="button secondary small rest-start" type="button" onClick={() => { timer.start(suggested); setAnnounce(`Descanso de ${spoken(suggested)} iniciado.`) }}>
              <Play size={15} weight="fill" />Iniciar descanso
            </button>
          </>
        : <>
            <span className="rest-copy"><strong>Descanso livre</strong><small>opcional</small></span>
            <span className="rest-presets" role="group" aria-label="Iniciar descanso de">
              {PRESETS.map(seconds => <button key={seconds} className="button secondary small" type="button"
                onClick={() => { timer.start(seconds); setAnnounce(`Descanso de ${spoken(seconds)} iniciado.`) }}>{formatRestShort(seconds)}</button>)}
            </span>
          </>}
    </div>
  }

  const progress = state.status === 'done' ? 1 : 1 - remainingMs / (state.duration || 1)
  return <div className="rest-timer" data-state={state.status} role="group" aria-label="Descanso">
    {live}
    <span className="rest-icon" aria-hidden="true"><Timer size={18} weight="bold" /></span>
    <span className="rest-copy">
      {state.status === 'done'
        ? <><strong>Descanso encerrado</strong><small>Siga quando estiver pronto.</small></>
        : <>
            <strong className="rest-clock" role="timer" aria-label={`Descanso: ${clock(remainingMs)} restantes`}>{clock(remainingMs)}</strong>
            <small>{state.status === 'paused' ? 'pausado' : `de ${formatRestShort(Math.round(state.duration / 1000))}`}</small>
          </>}
    </span>
    <span className="rest-actions">
      {state.status === 'running' && <button className="icon-button rest-action" type="button" onClick={timer.pause} aria-label="Pausar descanso"><Pause size={18} weight="fill" /></button>}
      {state.status === 'paused' && <button className="icon-button rest-action" type="button" onClick={timer.resume} aria-label="Retomar descanso"><Play size={18} weight="fill" /></button>}
      <button className="icon-button rest-action" type="button" onClick={timer.restart} aria-label="Reiniciar descanso"><ArrowCounterClockwise size={18} weight="bold" /></button>
      <button className="icon-button rest-action" type="button" onClick={timer.skip} aria-label={state.status === 'done' ? 'Fechar descanso' : 'Pular descanso'}>
        {state.status === 'done' ? <X size={18} weight="bold" /> : <SkipForward size={18} weight="fill" />}
      </button>
    </span>
    <span className="rest-bar" aria-hidden="true"><span style={{ '--progress': progress } as CSSProperties} /></span>
  </div>
}

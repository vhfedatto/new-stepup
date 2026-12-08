/**
 * Workout Player — estado TRANSITÓRIO dos temporizadores (cronômetro da série e descanso).
 *
 * Nada aqui é dado de negócio: séries, cargas e conclusões vão para o servidor na hora em que o aluno confirma.
 * Este módulo só guarda "o que está acontecendo agora" (série cronometrando, descanso contando) para sobreviver a
 * refresh, troca de aba, tela bloqueada e saída/retorno ao player.
 *
 * Regras:
 *  - O tempo SEMPRE sai do relógio (timestamps), nunca de decrementos de intervalo. Aba em segundo plano ou timers
 *    estrangulados pelo navegador não atrasam nem adiantam a contagem; o setInterval da tela só pede nova pintura.
 *  - Cronômetro (progressivo): acumulado + (agora − início do trecho atual). Pausar congela o acumulado.
 *  - Descanso (regressivo): fim previsto − agora, nunca negativo. Pausar guarda o restante.
 *  - Nada é registrado quando um tempo termina: concluir série exige ação explícita.
 *  - Estado parado há mais de STALE_MS (6 h) é descartado ao reabrir: volta para "pronto para a série".
 *  - O estado é reconciliado com o servidor ao carregar: se a série já foi salva (outro aparelho, retry), o
 *    cronômetro/descanso daquela série é descartado.
 *
 * Arquivo sem dependências (só tipos apagáveis): testado com `node --experimental-strip-types --test`.
 */

export type WorkActivity = {
  kind: 'work'
  position: number
  setNumber: number
  /** Início do trecho em andamento (epoch ms); null = pausado. */
  startedAt: number | null
  /** Tempo dos trechos anteriores (pausas não contam). */
  accumulatedMs: number
}

export type LogActivity = {
  kind: 'log'
  position: number
  setNumber: number
  /** Tempo medido pelo cronômetro; null = registrado sem cronômetro. */
  workedMs: number | null
}

export type RestActivity = {
  kind: 'rest'
  position: number
  /** Série que fica disponível ao fim do descanso. */
  nextSet: number
  durationMs: number
  /** Fim previsto (epoch ms); null = pausado. */
  endsAt: number | null
  /** Restante no momento da pausa (ou a duração, ao iniciar). */
  remainingMs: number
}

export type Activity = { kind: 'idle' } | WorkActivity | LogActivity | RestActivity

export type PlayerState = {
  v: 1
  executionId: number
  /** Exercício (position) em exibição no player. */
  view: number | null
  activity: Activity
  touchedAt: number
}

export const STALE_MS = 6 * 60 * 60 * 1000
/** Mesmo limite do banco (ck_execution_sets_duration). */
export const MAX_SET_SECONDS = 21600

export const IDLE: Activity = { kind: 'idle' }

// ---------------------------------------------------------------- cronômetro

export function startWork(position: number, setNumber: number, now: number): WorkActivity {
  return { kind: 'work', position, setNumber, startedAt: now, accumulatedMs: 0 }
}

export function elapsedMs(work: WorkActivity, now: number): number {
  return Math.max(0, work.accumulatedMs + (work.startedAt === null ? 0 : Math.max(0, now - work.startedAt)))
}

export function pauseWork(work: WorkActivity, now: number): WorkActivity {
  if (work.startedAt === null) return work
  return { ...work, startedAt: null, accumulatedMs: elapsedMs(work, now) }
}

export function resumeWork(work: WorkActivity, now: number): WorkActivity {
  if (work.startedAt !== null) return work
  return { ...work, startedAt: now }
}

/** "Concluir série": para o cronômetro e abre o registro com o tempo medido. */
export function finishWork(work: WorkActivity, now: number): LogActivity {
  return { kind: 'log', position: work.position, setNumber: work.setNumber, workedMs: elapsedMs(work, now) }
}

/** "Voltar" do registro: o cronômetro volta PAUSADO com o tempo medido (ou some, se não havia cronômetro). */
export function backFromLog(log: LogActivity): Activity {
  if (log.workedMs === null) return IDLE
  return { kind: 'work', position: log.position, setNumber: log.setNumber, startedAt: null, accumulatedMs: log.workedMs }
}

/** Segundos enviados ao servidor: só quando houve medição de pelo menos 1 s (limitado a 6 h). */
export function durationSeconds(workedMs: number | null): number | undefined {
  if (workedMs === null || !Number.isFinite(workedMs) || workedMs < 1000) return undefined
  return Math.min(MAX_SET_SECONDS, Math.round(workedMs / 1000))
}

// ---------------------------------------------------------------- descanso

export function startRest(position: number, nextSet: number, seconds: number, now: number): RestActivity {
  const durationMs = Math.max(0, Math.round(seconds * 1000))
  return { kind: 'rest', position, nextSet, durationMs, endsAt: now + durationMs, remainingMs: durationMs }
}

export function restRemainingMs(rest: RestActivity, now: number): number {
  // Limitado a [0, duração]: relógio do sistema ajustado para trás não "aumenta" o descanso.
  const remaining = rest.endsAt === null ? rest.remainingMs : rest.endsAt - now
  return Math.min(rest.durationMs, Math.max(0, remaining))
}

export function restFinished(rest: RestActivity, now: number): boolean {
  return restRemainingMs(rest, now) === 0
}

export function pauseRest(rest: RestActivity, now: number): RestActivity {
  if (rest.endsAt === null) return rest
  return { ...rest, endsAt: null, remainingMs: restRemainingMs(rest, now) }
}

export function resumeRest(rest: RestActivity, now: number): RestActivity {
  if (rest.endsAt !== null) return rest
  return { ...rest, endsAt: now + rest.remainingMs }
}

export function restartRest(rest: RestActivity, now: number): RestActivity {
  return { ...rest, endsAt: now + rest.durationMs, remainingMs: rest.durationMs }
}

/** Precisa de repintura periódica? (só enquanto algo conta). */
export function isTicking(activity: Activity, now: number): boolean {
  if (activity.kind === 'work') return activity.startedAt !== null
  if (activity.kind === 'rest') return activity.endsAt !== null && !restFinished(activity, now)
  return false
}

// ---------------------------------------------------------------- exibição

/** Cronômetro: segundos completos (0:59 → 1:00 só quando o minuto fecha). Descanso: arredonda para cima (nunca mostra 0:00 antes do fim). */
export function formatClock(ms: number, direction: 'up' | 'down' = 'up'): string {
  const safe = Math.max(0, Number.isFinite(ms) ? ms : 0)
  const total = direction === 'down' ? Math.ceil(safe / 1000) : Math.floor(safe / 1000)
  const hours = Math.floor(total / 3600)
  const minutes = Math.floor((total % 3600) / 60)
  const seconds = total % 60
  const mmss = `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`
  return hours > 0 ? `${hours}:${mmss}` : mmss
}

/** "1 minuto e 5 segundos" para leitores de tela. */
export function spokenDuration(ms: number): string {
  const total = Math.max(0, Math.round(ms / 1000))
  const minutes = Math.floor(total / 60)
  const seconds = total % 60
  const parts: string[] = []
  if (minutes) parts.push(`${minutes} minuto${minutes === 1 ? '' : 's'}`)
  if (seconds || !minutes) parts.push(`${seconds} segundo${seconds === 1 ? '' : 's'}`)
  return parts.join(' e ')
}

// ---------------------------------------------------------------- persistência e reconciliação

export type ServerItem = { position: number; done: boolean; skipped: boolean; savedSets: number }

/**
 * A atividade ainda faz sentido diante do servidor?
 *  - cronômetro/registro: a série em questão precisa ser a PRÓXIMA ainda não salva (e o exercício não pulado);
 *  - descanso: idem, e o exercício ainda pendente.
 */
export function reconcile(activity: Activity, items: ServerItem[]): Activity {
  if (activity.kind === 'idle') return activity
  const item = items.find(entry => entry.position === activity.position)
  if (!item || item.skipped) return IDLE
  if (activity.kind === 'rest') return !item.done && activity.nextSet === item.savedSets + 1 ? activity : IDLE
  return activity.setNumber === item.savedSets + 1 ? activity : IDLE
}

function isNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value)
}

function validActivity(value: unknown): Activity | null {
  if (!value || typeof value !== 'object') return null
  const a = value as Record<string, unknown>
  if (a.kind === 'idle') return IDLE
  if (!isNumber(a.position)) return null
  if (a.kind === 'work' && isNumber(a.setNumber) && isNumber(a.accumulatedMs) && (a.startedAt === null || isNumber(a.startedAt))) {
    return { kind: 'work', position: a.position, setNumber: a.setNumber, startedAt: a.startedAt as number | null, accumulatedMs: Math.max(0, a.accumulatedMs) }
  }
  if (a.kind === 'log' && isNumber(a.setNumber) && (a.workedMs === null || isNumber(a.workedMs))) {
    return { kind: 'log', position: a.position, setNumber: a.setNumber, workedMs: a.workedMs as number | null }
  }
  if (a.kind === 'rest' && isNumber(a.nextSet) && isNumber(a.durationMs) && isNumber(a.remainingMs) && (a.endsAt === null || isNumber(a.endsAt))) {
    return { kind: 'rest', position: a.position, nextSet: a.nextSet, durationMs: Math.max(0, a.durationMs), endsAt: a.endsAt as number | null, remainingMs: Math.max(0, a.remainingMs) }
  }
  return null
}

/** Lê o estado salvo desta execução. Corrompido, de outra execução ou velho demais = começa limpo. */
export function parseState(raw: string | null, executionId: number, now: number): PlayerState {
  const fresh: PlayerState = { v: 1, executionId, view: null, activity: IDLE, touchedAt: now }
  if (!raw) return fresh
  try {
    const value = JSON.parse(raw) as Record<string, unknown>
    if (value?.v !== 1 || value.executionId !== executionId || !isNumber(value.touchedAt)) return fresh
    const view = isNumber(value.view) ? value.view : null
    if (now - value.touchedAt > STALE_MS || value.touchedAt > now + 60_000) return { ...fresh, view }
    const activity = validActivity(value.activity)
    return { v: 1, executionId, view, activity: activity ?? IDLE, touchedAt: value.touchedAt }
  } catch {
    return fresh
  }
}

export const storageKey = (executionId: number) => `stepup.player.${executionId}`

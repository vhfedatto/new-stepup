import {
  ArrowCounterClockwise, CaretLeft, CaretRight, Check, ChartLineUp, FastForward, Info, ListNumbers, Pause, PencilSimple, Play,
  Plus, SkipForward, Timer, X,
} from '@phosphor-icons/react'
import { CSSProperties, ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useConfirm } from '../components/ConfirmDialog'
import ExecutionExercise from '../components/ExecutionExercise'
import ExerciseArt from '../components/ExerciseArt'
import SetLogForm from '../components/player/SetLogForm'
import { clearPlayerState, usePlayerClock } from '../components/player/usePlayerClock'
import StateMessage from '../components/StateMessage'
import { ApiError, errorMessage } from '../services/api'
import { catalogFor } from '../services/exerciseCatalog'
import {
  Activity, backFromLog, durationSeconds, elapsedMs, finishWork, formatClock, IDLE, pauseRest, pauseWork, reconcile, restartRest,
  restFinished, restRemainingMs, resumeRest, resumeWork, ServerItem, spokenDuration, startRest, startWork,
} from '../services/playerClock'
import {
  completeExerciseSets, deleteSet, Execution, ExecutionItem, finishExecution, getExecution, getMyWorkout, recordExerciseSets, saveSet,
  SetInput, skipExercise, startExecution, undoExercise, WorkoutDetail,
} from '../services/workouts'
import { formatDateTime, formatLoad, formatRestShort, plural, setLoadLabel } from '../utils/format'

const isOpen = (item: ExecutionItem) => !item.done && !item.skipped
const savedSets = (item: ExecutionItem) => item.sets?.length ?? 0
const serverItems = (execution: Execution): ServerItem[] =>
  execution.exercises.map(item => ({ position: item.position, done: item.done, skipped: Boolean(item.skipped), savedSets: savedSets(item) }))

/** Próximo exercício pendente depois de `from` (dá a volta); null = nenhum pendente. */
function nextOpen(execution: Execution, from: number | null) {
  const after = execution.exercises.find(item => isOpen(item) && (from === null || item.position > from))
  return (after ?? execution.exercises.find(isOpen))?.position ?? null
}

const canFinish = (execution: Execution) =>
  execution.exercises.every(item => !isOpen(item)) && execution.exercises.some(item => item.done)

/** Duração real (início → conclusão). Só existe quando as duas datas existem. */
function sessionDuration(execution: Execution) {
  if (!execution.completedAt) return null
  const ms = new Date(execution.completedAt).getTime() - new Date(execution.startedAt).getTime()
  if (!Number.isFinite(ms) || ms < 0) return null
  const minutes = Math.max(1, Math.round(ms / 60000))
  return minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h ${String(minutes % 60).padStart(2, '0')} min`
}

type Phase = 'ready' | 'work' | 'log' | 'rest' | 'all-sets' | 'done' | 'skipped'

function phaseOf(item: ExecutionItem, own: Activity | null): Phase {
  if (item.skipped) return 'skipped'
  if (own && own.kind !== 'idle') return own.kind
  if (item.done) return 'done'
  if (savedSets(item) >= item.prescribedSets) return 'all-sets'
  return 'ready'
}

/**
 * Workout Player (v1.2.x): execução guiada, um exercício por vez. O servidor é a fonte da verdade do progresso
 * (cada série é gravada ao ser confirmada; concluir/pular/finalizar também); o player só guarda localmente o
 * exercício em exibição e os temporizadores (services/playerClock.ts). Nada é registrado sem ação explícita:
 * navegar não conclui, o cronômetro não salva série, o fim do descanso não inicia a próxima.
 */
export default function WorkoutPlayer() {
  const { id } = useParams<{ id: string }>()
  const [workout, setWorkout] = useState<WorkoutDetail | null>(null)
  const [execution, setExecution] = useState<Execution | null>(null)
  const [finished, setFinished] = useState<Execution | null>(null)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [reloadKey, setReloadKey] = useState(0)
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [toast, setToast] = useState<{ key: number; text: string } | null>(null)
  const [sequenceOpen, setSequenceOpen] = useState(false)
  const [editing, setEditing] = useState(false)
  const [editError, setEditError] = useState('')
  const [announce, setAnnounce] = useState('')
  const inFlight = useRef(false)
  const [confirm, confirmDialog] = useConfirm()

  const running = execution?.status === 'IN_PROGRESS' ? execution : null
  const clock = usePlayerClock(running?.id ?? null)
  const { state, now, update } = clock

  useEffect(() => {
    if (!id) return
    let active = true
    setLoading(true)
    setLoadError('')
    Promise.all([getMyWorkout(id), getExecution(id)])
      .then(([detail, current]) => { if (active) { setWorkout(detail); setExecution(current) } })
      .catch(err => { if (active) setLoadError(errorMessage(err, 'Não foi possível abrir o treino.')) })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [id, reloadKey])

  // Reconcilia o estado local com o servidor (série salva em outro aparelho, exercício pulado...) e garante um
  // exercício em exibição: o salvo, ou o primeiro pendente.
  useEffect(() => {
    if (!running || !state) return
    const activity = reconcile(state.activity, serverItems(running))
    const viewOk = running.exercises.some(item => item.position === state.view)
    if (activity !== state.activity || !viewOk) {
      update(current => ({ activity, view: viewOk ? current.view : nextOpen(running, null) ?? running.exercises[0]?.position ?? null }))
    }
  }, [running, state, update])

  useEffect(() => {
    if (!toast) return
    const timeout = window.setTimeout(() => setToast(null), 3500)
    return () => window.clearTimeout(timeout)
  }, [toast])

  const item = running?.exercises.find(entry => entry.position === state?.view) ?? null
  const activity = state?.activity ?? IDLE
  const own = item && activity.kind !== 'idle' && activity.position === item.position ? activity : null
  const elsewhere = item && activity.kind !== 'idle' && activity.position !== item.position ? activity : null
  const phase = item ? phaseOf(item, own) : null
  const restDone = activity.kind === 'rest' && restFinished(activity, now)

  // Fim do descanso: aviso discreto (texto + leitor de tela). A próxima série NÃO começa sozinha.
  const restKey = activity.kind === 'rest' ? `${activity.position}-${activity.nextSet}` : ''
  const announcedRest = useRef('')
  useEffect(() => {
    if (restDone && announcedRest.current !== restKey) {
      announcedRest.current = restKey
      setAnnounce(`Descanso encerrado. Série ${activity.kind === 'rest' ? activity.nextSet : ''} disponível.`)
    }
  }, [restDone, restKey, activity])

  /** Executa uma ação de servidor com trava contra duplo clique e ressincroniza em caso de conflito (409). */
  const run = useCallback(async (label: string, action: () => Promise<void>) => {
    if (!id || inFlight.current) return false
    inFlight.current = true
    setBusy(label)
    setError('')
    try {
      await action()
      return true
    } catch (err) {
      setError(errorMessage(err, 'Não foi possível salvar. Verifique a conexão e tente de novo.'))
      if (err instanceof ApiError && err.status === 409) {
        const current = await getExecution(id).catch(() => undefined)
        if (current === null) { setExecution(null); setNotice('Este treino não está mais em andamento (foi finalizado ou descartado em outro aparelho).') }
        else if (current) setExecution(current)
      }
      return false
    } finally {
      inFlight.current = false
      setBusy(null)
    }
  }, [id])

  if (!id) return null
  const backTo = `/my-workouts/${id}`

  if (loading) return <PlayerFrame back={backTo}><StateMessage kind="loading" text="Abrindo o treino..." rows={2} /></PlayerFrame>
  if (loadError) return <PlayerFrame back={backTo}><StateMessage kind="error" text={loadError} onRetry={() => setReloadKey(key => key + 1)} /></PlayerFrame>

  if (finished) return <PlayerFrame back={backTo} title={finished.workoutName ?? workout?.name}><FinishScreen execution={finished} /></PlayerFrame>

  if (!running) {
    const executable = workout?.access ? workout.access.executable && workout.active !== false : workout?.active !== false
    return <PlayerFrame back={backTo} title={workout?.name}>
      <div className="player-empty">
        <StateMessage kind="empty" icon={<Timer size={26} weight="duotone" />} title="Nenhum treino em andamento"
          text={notice || (executable ? 'Inicie o treino para registrar as séries. Se você já começou em outro aparelho, ele continua de onde parou.' : 'Este treino está disponível só para consulta.')}
          action={<div className="player-empty-actions">
            {executable && workout && workout.exercises.length > 0 && <button className="button" type="button" disabled={busy !== null}
              onClick={() => run('start', async () => { setExecution(await startExecution(id)); setNotice('') })}>
              {busy === 'start' ? <span className="spinner" aria-hidden="true" /> : <Play size={18} weight="fill" />}Iniciar treino
            </button>}
            <Link className="button secondary" to={backTo}>Voltar ao treino</Link>
          </div>} />
        {error && <p className="form-error" role="alert">{error}</p>}
      </div>
    </PlayerFrame>
  }

  if (!item || !state || !phase) return <PlayerFrame back={backTo}><StateMessage kind="loading" rows={2} /></PlayerFrame>

  const exec = running
  const index = exec.exercises.indexOf(item)
  const total = exec.exercises.length
  const resolved = exec.exercises.filter(entry => !isOpen(entry)).length
  const finishable = canFinish(exec)
  const saved = savedSets(item)
  const currentSet = own?.kind === 'work' || own?.kind === 'log' ? own.setNumber : own?.kind === 'rest' ? own.nextSet : saved + 1
  const prev = exec.exercises[index - 1]
  const next = exec.exercises[index + 1]
  const nextPending = nextOpen(exec, item.position)
  const nextPendingItem = exec.exercises.find(entry => entry.position === nextPending && entry.position !== item.position)
  const catalog = catalogFor(item)

  const go = (position: number) => { setError(''); setSequenceOpen(false); update(() => ({ view: position })) }

  async function startSet() {
    if (elsewhere && (elsewhere.kind === 'work' || elsewhere.kind === 'log')) {
      const other = exec.exercises.find(entry => entry.position === elsewhere.position)
      if (!await confirm({ title: 'Trocar de exercício?', message: `A série ${elsewhere.setNumber} de ${other?.name ?? 'outro exercício'} está com o cronômetro aberto e ainda não foi registrada. O tempo medido será descartado.`, confirmLabel: 'Começar esta série', cancelLabel: 'Cancelar' })) return
    }
    setError('')
    update((_, at) => ({ activity: startWork(item!.position, currentSet, at) }))
    setAnnounce(`Série ${currentSet} iniciada.`)
  }

  function logWithoutTimer() {
    setError('')
    update(() => ({ activity: { kind: 'log', position: item!.position, setNumber: currentSet, workedMs: null } }))
  }

  async function submitSet(input: SetInput, note: string) {
    if (own?.kind !== 'log') return
    const log = own
    const target = item!
    const wasDone = target.done
    await run('save', async () => {
      const afterSave = await saveSet(id!, target.position, log.setNumber, { ...input, durationSeconds: durationSeconds(log.workedMs) })
      setExecution(afterSave)
      const updated = afterSave.exercises.find(entry => entry.position === target.position)!
      const count = savedSets(updated)
      if (!wasDone && count >= updated.prescribedSets) {
        // Última série planejada: o mesmo toque conclui o exercício (rótulo "Salvar e concluir exercício").
        update(() => ({ activity: IDLE }))
        const completed = await completeExerciseSets(id!, target.position, note)
        setExecution(completed)
        const following = nextOpen(completed, target.position)
        update(() => ({ activity: IDLE, view: following ?? target.position }))
        setToast({ key: Date.now(), text: `${updated.name} concluído · ${plural(count, 'série')}` })
        setAnnounce(`${updated.name} concluído.`)
      } else if (!wasDone && updated.prescribedRest && updated.prescribedRest > 0) {
        update((_, at) => ({ activity: startRest(target.position, log.setNumber + 1, updated.prescribedRest!, at) }))
        setAnnounce(`Série ${log.setNumber} salva. Descanso de ${spokenDuration(updated.prescribedRest * 1000)}.`)
      } else {
        update(() => ({ activity: IDLE }))
        setAnnounce(`Série ${log.setNumber} salva.`)
      }
    })
  }

  async function completeExercise() {
    const target = item!
    await run('complete', async () => {
      const completed = await completeExerciseSets(id!, target.position)
      setExecution(completed)
      update(() => ({ activity: IDLE, view: nextOpen(completed, target.position) ?? target.position }))
      setToast({ key: Date.now(), text: `${target.name} concluído` })
    })
  }

  async function skip() {
    const target = item!
    if (!await confirm({ title: `Não fazer ${target.name} hoje?`, message: 'O exercício fica como "não feito" nesta sessão e não conta séries nem volume. Dá para voltar atrás até finalizar o treino.', confirmLabel: 'Marcar como não feito', cancelLabel: 'Voltar' })) return
    await run('skip', async () => {
      const updated = await skipExercise(id!, target.position)
      setExecution(updated)
      update(current => ({ activity: current.activity.kind !== 'idle' && current.activity.position === target.position ? IDLE : current.activity, view: nextOpen(updated, target.position) ?? target.position }))
    })
  }

  async function undo() {
    const target = item!
    await run('undo', async () => { setExecution(await undoExercise(id!, target.position)) })
  }

  async function finish() {
    const current = exec
    await run('finish', async () => {
      const { execution: done } = await finishExecution(id!)
      clearPlayerState(current.id)
      setFinished(done)
      setExecution(done)
    })
  }

  // ---------------------------------------------------------------- painel de controle (timer + ações)
  let timer: ReactNode = null
  let actions: ReactNode = null

  if (phase === 'work' && own?.kind === 'work') {
    const paused = own.startedAt === null
    const ms = elapsedMs(own, now)
    timer = <TimerFace mode={paused ? 'paused' : 'work'} label={paused ? `Série ${own.setNumber} · pausada` : `Série ${own.setNumber} em execução`}
      value={formatClock(ms)} spoken={`Tempo da série: ${spokenDuration(ms)}`} sub="Cronômetro da série" />
    actions = <>
      <button className="button player-primary" type="button" onClick={() => update((_, at) => ({ activity: finishWork(own, at) }))}><Check size={20} weight="bold" />Concluir série</button>
      <div className="player-secondary">
        {paused
          ? <button className="button secondary" type="button" onClick={() => update((_, at) => ({ activity: resumeWork(own, at) }))}><Play size={16} weight="fill" />Retomar</button>
          : <button className="button secondary" type="button" onClick={() => update((_, at) => ({ activity: pauseWork(own, at) }))}><Pause size={16} weight="fill" />Pausar</button>}
        <button className="button secondary" type="button" onClick={() => update(() => ({ activity: IDLE }))}><X size={16} weight="bold" />Cancelar cronômetro</button>
      </div>
    </>
  } else if (phase === 'log' && own?.kind === 'log') {
    actions = <SetLogForm key={`${item.position}-${own.setNumber}`} item={item} setNumber={own.setNumber} workedMs={own.workedMs}
      completes={!item.done && own.setNumber >= item.prescribedSets} busy={busy === 'save'}
      onBack={() => update(() => ({ activity: backFromLog(own) }))} onSubmit={submitSet} />
  } else if (phase === 'rest' && own?.kind === 'rest') {
    const remaining = restRemainingMs(own, now)
    const paused = own.endsAt === null
    const progress = own.durationMs ? 1 - remaining / own.durationMs : 1
    timer = <TimerFace mode={restDone ? 'rest-done' : paused ? 'paused' : 'rest'} label={restDone ? 'Descanso encerrado' : paused ? 'Descanso pausado' : 'Descanso'}
      value={formatClock(remaining, 'down')} spoken={restDone ? 'Descanso encerrado' : `Descanso: ${spokenDuration(remaining)} restantes`}
      sub={restDone ? `Série ${own.nextSet} disponível quando você quiser` : `Próxima: série ${own.nextSet} de ${item.prescribedSets} · ${formatRestShort(Math.round(own.durationMs / 1000))} prescritos`}
      progress={progress} />
    // Contando: só controles do descanso (nada começa sozinho). Encerrado: a próxima série fica disponível.
    actions = restDone
      ? <button className="button player-primary" type="button" onClick={startSet}><Play size={20} weight="fill" />Iniciar série {own.nextSet}</button>
      : <div className="player-secondary rest-controls">
          {paused
            ? <button className="button secondary" type="button" onClick={() => update((_, at) => ({ activity: resumeRest(own, at) }))}><Play size={16} weight="fill" />Retomar</button>
            : <button className="button secondary" type="button" onClick={() => update((_, at) => ({ activity: pauseRest(own, at) }))}><Pause size={16} weight="fill" />Pausar</button>}
          <button className="button secondary" type="button" onClick={() => update((_, at) => ({ activity: restartRest(own, at) }))}><ArrowCounterClockwise size={16} weight="bold" />Reiniciar</button>
          <button className="button secondary" type="button" onClick={() => update(() => ({ activity: IDLE }))}><SkipForward size={16} weight="fill" />Pular descanso</button>
        </div>
  } else if (phase === 'ready') {
    timer = <TimerFace mode="idle" label={`Série ${currentSet} de ${item.prescribedSets}`} value="00:00" spoken="Cronômetro parado" sub="O cronômetro começa quando você iniciar a série" />
    actions = <>
      <button className="button player-primary" type="button" onClick={startSet}><Play size={20} weight="fill" />Iniciar série {currentSet}</button>
      <div className="player-secondary">
        <button className="button secondary" type="button" onClick={logWithoutTimer}><PencilSimple size={16} weight="bold" />Registrar sem cronômetro</button>
        <button className="button secondary" type="button" onClick={skip} disabled={busy !== null}><FastForward size={16} weight="bold" />Não vou fazer</button>
      </div>
    </>
  } else if (phase === 'all-sets') {
    timer = <TimerFace mode="done" label="Séries registradas" value={`${saved}/${item.prescribedSets}`} spoken={`${saved} séries registradas`} sub="Falta concluir o exercício" />
    actions = <>
      <button className="button player-primary" type="button" onClick={completeExercise} disabled={busy !== null} aria-busy={busy === 'complete'}>
        {busy === 'complete' ? <span className="spinner" aria-hidden="true" /> : <Check size={20} weight="bold" />}Concluir exercício
      </button>
      <div className="player-secondary">
        <button className="button secondary" type="button" onClick={startSet}><Plus size={16} weight="bold" />Série extra</button>
        <button className="button secondary" type="button" onClick={() => { setEditError(''); setEditing(true) }}><PencilSimple size={16} weight="bold" />Revisar séries</button>
      </div>
    </>
  } else if (phase === 'done') {
    timer = <TimerFace mode="done" label="Exercício concluído" value={`${saved} ${saved === 1 ? 'série' : 'séries'}`} spoken={`Exercício concluído com ${saved} séries`}
      sub={nextPendingItem ? `Próximo: ${nextPendingItem.name}` : finishable ? 'Tudo registrado' : undefined} />
    actions = <>
      {!finishable && nextPendingItem && <button className="button player-primary" type="button" onClick={() => go(nextPendingItem.position)}>Próximo exercício<CaretRight size={18} weight="bold" /></button>}
      <div className="player-secondary">
        <button className="button secondary" type="button" onClick={() => { setEditError(''); setEditing(true) }}><PencilSimple size={16} weight="bold" />Corrigir séries</button>
        <button className="button secondary" type="button" onClick={startSet}><Plus size={16} weight="bold" />Série extra</button>
        <button className="button secondary" type="button" onClick={undo} disabled={busy !== null}><ArrowCounterClockwise size={16} weight="bold" />Reabrir exercício</button>
      </div>
    </>
  } else if (phase === 'skipped') {
    timer = <TimerFace mode="idle" label="Não feito nesta sessão" value="—" spoken="Exercício marcado como não feito" sub="Não conta séries nem volume" />
    actions = <>
      {!finishable && nextPendingItem && <button className="button player-primary" type="button" onClick={() => go(nextPendingItem.position)}>Próximo exercício<CaretRight size={18} weight="bold" /></button>}
      <div className="player-secondary">
        <button className="button secondary" type="button" onClick={undo} disabled={busy !== null}><ArrowCounterClockwise size={16} weight="bold" />Fazer agora</button>
      </div>
    </>
  }

  const elsewhereItem = elsewhere ? exec.exercises.find(entry => entry.position === elsewhere.position) : undefined
  const setDots = Math.max(item.prescribedSets, saved, currentSet > saved && !item.done ? currentSet : 0)
  const plannedLoad = formatLoad(item.prescribedLoad, item.prescribedLoadUnit)
  const setLine = item.skipped ? 'Não feito nesta sessão'
    : item.done ? `Concluído · ${plural(saved, 'série')}`
    : phase === 'all-sets' ? `${saved} de ${item.prescribedSets} séries registradas`
    : currentSet > item.prescribedSets ? `Série extra ${currentSet}` : `Série ${currentSet} de ${item.prescribedSets}`

  const sequence = <PlayerSequence execution={exec} view={item.position} onSelect={go} />

  return <div className="player-shell">
    <header className="player-header">
      <Link className="player-exit" to={backTo} aria-label="Sair do player (o progresso fica salvo)"><X size={20} weight="bold" /></Link>
      <div className="player-heading">
        <small>{exec.workoutName ?? workout?.name}</small>
        <strong>Exercício {index + 1} de {total}</strong>
      </div>
      <button className="player-sequence-toggle" type="button" onClick={() => setSequenceOpen(true)} aria-haspopup="dialog" aria-label={`Ver sequência: ${resolved} de ${total} exercícios resolvidos`}>
        <ListNumbers size={18} weight="bold" aria-hidden="true" /><span aria-hidden="true">{resolved}/{total}</span>
      </button>
      <span className="player-progress" role="progressbar" aria-label="Progresso do treino" aria-valuemin={0} aria-valuemax={total} aria-valuenow={resolved}>
        <span style={{ '--progress': total ? resolved / total : 0 } as CSSProperties} />
      </span>
    </header>

    <aside className="player-aside" aria-label="Sequência do treino">
      <h2>Sequência</h2>
      {sequence}
      <FinishBlock execution={exec} busy={busy === 'finish'} disabled={busy !== null} onFinish={finish} compact />
    </aside>

    <main className="player-main">
      <section className="player-stage" key={item.position} aria-labelledby="player-exercise-name">
        <div className="player-art"><ExerciseArt muscleGroup={item.muscleGroup} equipment={item.equipment ?? catalog?.equipment} seed={item.name} size="lg" /></div>
        <p className="player-kicker">{item.muscleGroup ?? 'Exercício'}{item.equipment || catalog?.equipment ? ` · ${item.equipment ?? catalog?.equipment}` : ''}</p>
        <h1 id="player-exercise-name">{item.name}</h1>
        <p className={`player-setline${item.done ? ' done' : item.skipped ? ' skipped' : ''}`}>{setLine}</p>
        <ol className="player-dots" aria-hidden="true">
          {Array.from({ length: setDots }, (_, i) => <li key={i} className={i < saved ? 'done' : i === currentSet - 1 && !item.done && !item.skipped ? 'current' : ''} />)}
        </ol>
        <dl className="player-dose">
          <div><dt>Séries</dt><dd>{item.prescribedSets}</dd></div>
          <div><dt>Repetições</dt><dd>{item.prescribedReps}</dd></div>
          {plannedLoad && <div><dt>Carga planejada</dt><dd>{plannedLoad}</dd></div>}
          <div><dt>Descanso</dt><dd>{item.prescribedRest ? formatRestShort(item.prescribedRest) : 'Livre'}</dd></div>
        </dl>
        {item.prescribedNotes && <p className="player-note"><Info size={16} weight="bold" aria-hidden="true" />{item.prescribedNotes}</p>}
        {saved > 0 && <ul className="player-sets" aria-label="Séries registradas">
          {(item.sets ?? []).map(set => <li key={set.setNumber}>
            <span>Série {set.setNumber}</span>
            <b>{set.reps} reps</b>
            <span>{setLoadLabel(set)}{set.durationSeconds ? ` · ${formatClock(set.durationSeconds * 1000)}` : ''}</span>
          </li>)}
        </ul>}
        {catalog && catalog.steps.length > 0 && <details className="player-howto">
          <summary>Como executar</summary>
          <ol>{catalog.steps.map(step => <li key={step}>{step}</li>)}</ol>
        </details>}
      </section>

      <section className={`player-dock phase-${phase}`} aria-label="Controles da série">
        {elsewhere && elsewhereItem && <button type="button" className="player-elsewhere" onClick={() => go(elsewhere.position)}>
          <Timer size={16} weight="bold" aria-hidden="true" />
          <span>{elsewhere.kind === 'rest' ? `Descanso de ${elsewhereItem.name}: ${formatClock(restRemainingMs(elsewhere, now), 'down')}` : elsewhere.kind === 'work' ? `${elsewhereItem.name} · série ${elsewhere.setNumber}: ${formatClock(elapsedMs(elsewhere, now))}` : `${elsewhereItem.name} · série ${elsewhere.setNumber} aguardando registro`}</span>
          <strong>Voltar</strong>
        </button>}
        {timer}
        <div className="player-actions">{actions}</div>
        {error && <p className="form-error" role="alert">{error}</p>}
        {finishable && <FinishBlock execution={exec} busy={busy === 'finish'} disabled={busy !== null} onFinish={finish} />}
        <nav className="player-nav" aria-label="Navegar entre exercícios">
          <button type="button" className="player-nav-button" onClick={() => prev && go(prev.position)} disabled={!prev}><CaretLeft size={18} weight="bold" aria-hidden="true" /><span>Anterior</span></button>
          <span className="player-nav-hint">{nextPendingItem && phase !== 'done' ? `Depois: ${nextPendingItem.name}` : `${resolved} de ${total} resolvidos`}</span>
          <button type="button" className="player-nav-button" onClick={() => next && go(next.position)} disabled={!next}><span>Próximo</span><CaretRight size={18} weight="bold" aria-hidden="true" /></button>
        </nav>
      </section>
    </main>

    {toast && <div className="player-toast" role="status" key={toast.key}><Check size={16} weight="bold" aria-hidden="true" />{toast.text}</div>}
    <span className="visually-hidden" aria-live="polite">{announce}</span>

    {sequenceOpen && <PlayerSheet title="Sequência do treino" onClose={() => setSequenceOpen(false)}>
      {sequence}
      <FinishBlock execution={exec} busy={busy === 'finish'} disabled={busy !== null} onFinish={finish} compact />
    </PlayerSheet>}

    {editing && <PlayerSheet title={`Séries de ${item.name}`} onClose={() => setEditing(false)}>
      <ol className="exec-list player-editor">
        <ExecutionExercise key={`${exec.id}-${item.position}`} item={item} executionId={exec.id} index={index + 1} total={total}
          open current={false} readOnly={false} busy={busy !== null} locked={false} error={editError}
          onToggle={() => undefined}
          onRecord={(sets, note) => run('edit', async () => {
            setEditError('')
            setExecution(await recordExerciseSets(id, item.position, sets, note))
            update(current => ({ activity: current.activity.kind !== 'idle' && current.activity.position === item.position ? IDLE : current.activity }))
            setEditing(false)
          }).then(ok => { if (!ok) setEditError('Não foi possível salvar. Tente de novo.') })}
          onSaveSet={(setNumber, set) => run('edit', async () => { setExecution(await saveSet(id, item.position, setNumber, set)) })}
          onDeleteSet={setNumber => { void run('edit', async () => { setExecution(await deleteSet(id, item.position, setNumber)) }) }}
          onSkip={() => { setEditing(false); void skip() }}
          onUndo={() => { void run('edit', async () => { setExecution(await undoExercise(id, item.position)) }) }} />
      </ol>
    </PlayerSheet>}
    {confirmDialog}
  </div>
}

// ---------------------------------------------------------------- peças

function PlayerFrame({ back, title, children }: { back: string; title?: string; children: ReactNode }) {
  return <div className="player-shell player-simple">
    <header className="player-header">
      <Link className="player-exit" to={back} aria-label="Voltar ao treino"><X size={20} weight="bold" /></Link>
      <div className="player-heading"><small>Workout Player</small><strong>{title ?? 'Treino'}</strong></div>
    </header>
    <main className="player-main">{children}</main>
  </div>
}

function TimerFace({ mode, label, value, spoken, sub, progress }: { mode: string; label: string; value: string; spoken: string; sub?: string; progress?: number }) {
  return <div className="player-timer" data-mode={mode}>
    <span className="player-timer-label">{mode === 'rest' || mode === 'rest-done' ? <Timer size={15} weight="bold" aria-hidden="true" /> : null}{label}</span>
    <strong className="player-clock" role="timer" aria-label={spoken}>{value}</strong>
    {sub && <span className="player-timer-sub">{sub}</span>}
    {progress !== undefined && <span className="player-timer-bar" aria-hidden="true"><span style={{ '--progress': Math.min(1, Math.max(0, progress)) } as CSSProperties} /></span>}
  </div>
}

function PlayerSequence({ execution, view, onSelect }: { execution: Execution; view: number; onSelect: (position: number) => void }) {
  return <ol className="player-sequence">
    {execution.exercises.map((entry, i) => {
      const count = savedSets(entry)
      const status = entry.done ? `Feito · ${plural(count, 'série')}` : entry.skipped ? 'Não feito' : count > 0 ? `${count} de ${entry.prescribedSets} séries` : `${entry.prescribedSets} × ${entry.prescribedReps}`
      return <li key={entry.position}>
        <button type="button" className={`${entry.done ? 'done' : entry.skipped ? 'skipped' : count > 0 ? 'started' : ''}`} aria-current={entry.position === view ? 'step' : undefined} onClick={() => onSelect(entry.position)}>
          <span className="player-sequence-mark" aria-hidden="true">{entry.done ? <Check size={14} weight="bold" /> : entry.skipped ? <FastForward size={13} weight="bold" /> : i + 1}</span>
          <span className="player-sequence-copy"><strong>{entry.name}</strong><small>{status}</small></span>
        </button>
      </li>
    })}
  </ol>
}

function FinishBlock({ execution, busy, disabled, onFinish, compact = false }: { execution: Execution; busy: boolean; disabled: boolean; onFinish: () => void; compact?: boolean }) {
  const pending = execution.exercises.filter(isOpen).length
  const ready = canFinish(execution)
  if (!ready) {
    if (!compact) return null
    return <p className="player-finish-hint">{pending > 0 ? `Falta${pending > 1 ? 'm' : ''} ${plural(pending, 'exercício')} para finalizar (registre ou marque como não feito).` : 'Registre pelo menos um exercício para finalizar.'}</p>
  }
  return <div className={`player-finish-block${compact ? ' compact' : ''}`}>
    {!compact && <p><Check size={16} weight="bold" aria-hidden="true" />Todos os exercícios resolvidos.</p>}
    <button className="button player-primary player-finish-button" type="button" onClick={onFinish} disabled={disabled} aria-busy={busy}>
      {busy ? <span className="spinner" aria-hidden="true" /> : <Check size={20} weight="bold" />}{busy ? 'Finalizando...' : 'Finalizar treino'}
    </button>
  </div>
}

function PlayerSheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current
    const opener = document.activeElement as HTMLElement | null
    if (dialog && !dialog.open) dialog.showModal()
    return () => { if (opener?.isConnected) opener.focus() }
  }, [])
  return <dialog ref={ref} className="player-sheet" aria-label={title}
    onCancel={event => { event.preventDefault(); onClose() }}
    onClick={event => { if (event.target === ref.current) onClose() }}>
    <div className="player-sheet-body">
      <div className="player-sheet-head">
        <h2>{title}</h2>
        <button type="button" className="icon-button" onClick={onClose} aria-label="Fechar"><X size={18} weight="bold" /></button>
      </div>
      {children}
    </div>
  </dialog>
}

function FinishScreen({ execution }: { execution: Execution }) {
  const done = execution.exercises.filter(item => item.done)
  const sets = done.flatMap(item => item.sets ?? [])
  const timed = sets.filter(set => set.durationSeconds)
  const timedMs = timed.reduce((sum, set) => sum + (set.durationSeconds ?? 0) * 1000, 0)
  const spent = sessionDuration(execution)
  const loads = sets.filter(set => set.loadKg != null)
  const volume = loads.length ? Math.round(loads.reduce((sum, set) => sum + set.loadKg! * set.reps, 0)) : null
  const skipped = execution.exercises.filter(item => item.skipped).length
  const summary = useMemo(() => [
    { label: 'Exercícios feitos', value: `${done.length} de ${execution.total}` },
    { label: 'Séries registradas', value: String(sets.length) },
    ...(spent ? [{ label: 'Duração da sessão', value: spent }] : []),
    ...(timed.length ? [{ label: 'Tempo cronometrado', value: formatClock(timedMs), note: `${timed.length} de ${sets.length} séries` }] : []),
    ...(volume != null ? [{ label: 'Volume', value: `${volume.toLocaleString('pt-BR')} kg`, note: 'séries com carga' }] : []),
  ], [done.length, execution.total, sets.length, spent, timed.length, timedMs, volume])

  return <section className="player-finish" aria-labelledby="player-finish-title">
    <span className="player-finish-check" aria-hidden="true"><Check size={34} weight="bold" /></span>
    <h1 id="player-finish-title">Treino concluído</h1>
    <p>{execution.workoutName}{execution.completedAt ? ` · ${formatDateTime(execution.completedAt)}` : ''}</p>
    <dl className="player-finish-stats">
      {summary.map(entry => <div key={entry.label}><dt>{entry.label}</dt><dd>{entry.value}</dd>{entry.note && <small>{entry.note}</small>}</div>)}
    </dl>
    {skipped > 0 && <p className="field-hint">{plural(skipped, 'exercício marcado', 'exercícios marcados')} como não feito.</p>}
    <div className="player-finish-actions">
      <Link className="button" to={`/my-history/${execution.id}`}>Ver detalhe da sessão</Link>
      <Link className="button secondary" to="/my-evolution"><ChartLineUp size={17} weight="bold" />Ver evolução</Link>
      <Link className="button secondary" to="/my-workouts">Voltar aos treinos</Link>
    </div>
  </section>
}

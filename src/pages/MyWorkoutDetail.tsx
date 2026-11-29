import { Barbell, ChartLineUp, CheckCircle, ListNumbers, Play, StackSimple } from '@phosphor-icons/react'
import { CSSProperties, useEffect, useRef, useState } from 'react'
import { Link, useLocation, useParams } from 'react-router-dom'
import BackLink from '../components/BackLink'
import CompleteAction from '../components/CompleteAction'
import ExecutionExercise from '../components/ExecutionExercise'
import RestTimer, { useRestTimer } from '../components/RestTimer'
import SectionHeader from '../components/SectionHeader'
import StateMessage from '../components/StateMessage'
import SwapIcon from '../components/SwapIcon'
import WorkoutExerciseList from '../components/WorkoutExerciseList'
import WorkoutHero from '../components/WorkoutHero'
import { ApiError, errorMessage } from '../services/api'
import {
  Execution, finishExecution, getExecution, getMyWorkout, listMyWorkouts, recordExercise, startExecution, undoExercise,
  WorkoutDetail, WorkoutSummary,
} from '../services/workouts'
import { formatDateTime, plural } from '../utils/format'
import { timeAgo } from '../utils/visual'

const firstPending = (execution: Execution) => execution.exercises.find(item => !item.done)?.position ?? null

const reducedMotion = () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

/** Duração real (início → conclusão), em minutos; só exibida quando as duas datas existem. */
function duration(execution: Execution) {
  if (!execution.completedAt) return null
  const minutes = Math.round((new Date(execution.completedAt).getTime() - new Date(execution.startedAt).getTime()) / 60000)
  if (!Number.isFinite(minutes) || minutes < 0) return null
  if (minutes < 60) return `${Math.max(1, minutes)} min`
  return `${Math.floor(minutes / 60)} h ${String(minutes % 60).padStart(2, '0')} min`
}

/**
 * Treino na visão do aluno (STEP-16). Desde a v0.1.8 a execução é registrada exercício a exercício
 * (Iniciar → registrar cada um → Finalizar). Tudo fica no servidor: recarregar ou trocar de aparelho
 * retoma de onde parou. A finalização usa a mesma Idempotency-Key da conclusão (sem duplicar).
 * v0.1.9: confirmação em um toque, exercício atual destacado, avanço automático e descanso opcional.
 */
export default function MyWorkoutDetail() {
  const { id } = useParams<{ id: string }>()
  // Resumo vindo do card clicado: o cabeçalho aparece na hora (e recebe a expansão do card).
  const preview = (useLocation().state as { preview?: WorkoutSummary } | null)?.preview
  const [workout, setWorkout] = useState<WorkoutDetail | null>(null)
  const [summary, setSummary] = useState<WorkoutSummary | null>(preview && String(preview.id) === id ? preview : null)
  const [execution, setExecution] = useState<Execution | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [open, setOpen] = useState<number | null>(null)
  const [savingPosition, setSavingPosition] = useState<number | null>(null)
  const [itemError, setItemError] = useState<{ position: number; text: string } | null>(null)
  const [starting, setStarting] = useState(false)
  const [startError, setStartError] = useState('')
  const [finishing, setFinishing] = useState(false)
  const [finished, setFinished] = useState<Execution | null>(null)
  const [finishError, setFinishError] = useState('')
  const inFlight = useRef(false)
  const listRef = useRef<HTMLOListElement>(null)
  const scrollTarget = useRef<number | null>(null)
  const rest = useRestTimer(id ?? '')

  useEffect(() => {
    if (!id) return
    let active = true
    // O resumo (conclusões anteriores) é complementar: se falhar, o treino continua utilizável.
    Promise.all([getMyWorkout(id), getExecution(id), listMyWorkouts().catch(() => [] as WorkoutSummary[])])
      .then(([item, current, list]) => {
        if (!active) return
        setWorkout(item)
        setExecution(current)
        if (current) {
          // Retomando: leva o exercício atual para a tela (o cabeçalho do treino ocupa a primeira dobra no celular).
          const position = firstPending(current)
          if (position !== null && current.doneCount > 0) scrollTarget.current = position
          setOpen(position)
        }
        setSummary(existing => list.find(w => w.id === item.id) ?? existing)
      })
      .catch(err => { if (active) setError(errorMessage(err, 'Não foi possível carregar o treino.')) })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [id])

  // Depois de registrar, o próximo exercício entra na tela (sem pular a página se já estiver visível).
  useEffect(() => {
    if (scrollTarget.current === null || open !== scrollTarget.current) return
    scrollTarget.current = null
    const node = listRef.current?.querySelector<HTMLElement>(`[data-position="${open}"]`)
    node?.scrollIntoView({ behavior: reducedMotion() ? 'auto' : 'smooth', block: 'nearest' })
  }, [open, execution])

  async function handleStart() {
    if (!id || inFlight.current) return
    inFlight.current = true
    setStarting(true)
    setStartError('')
    try {
      const started = await startExecution(id)
      setExecution(started)
      setOpen(firstPending(started))
    } catch (err) {
      setStartError(errorMessage(err, 'Não foi possível iniciar o treino. Tente novamente.'))
    } finally {
      inFlight.current = false
      setStarting(false)
    }
  }

  /**
   * v0.1.10: 409 ao registrar/desfazer = a execução mudou no servidor (finalizada ou reiniciada em outro
   * aparelho). A tela volta ao estado real em vez de continuar mostrando a execução antiga.
   */
  function resyncAfterConflict(err: unknown) {
    if (!id || !(err instanceof ApiError) || err.status !== 409) return
    getExecution(id).then(current => {
      setExecution(current)
      if (!current) {
        setOpen(null)
        setItemError(null)
        setStartError(err.message)
      }
    }).catch(() => undefined)
  }

  async function handleRecord(position: number, reps: number[], note: string) {
    if (!id || inFlight.current) return
    inFlight.current = true
    setSavingPosition(position)
    setItemError(null)
    try {
      const updated = await recordExercise(id, position, reps, note)
      setExecution(updated)
      // Próximo pendente abre sozinho; o registrado fecha mostrando o resumo.
      const next = updated.exercises.find(item => !item.done && item.position > position)?.position ?? firstPending(updated)
      scrollTarget.current = next
      setOpen(next)
    } catch (err) {
      setItemError({ position, text: errorMessage(err, 'Não foi possível registrar. Tente novamente.') })
      resyncAfterConflict(err)
    } finally {
      inFlight.current = false
      setSavingPosition(null)
    }
  }

  async function handleUndo(position: number) {
    if (!id || inFlight.current) return
    inFlight.current = true
    setSavingPosition(position)
    setItemError(null)
    try {
      setExecution(await undoExercise(id, position))
      setOpen(position)
    } catch (err) {
      setItemError({ position, text: errorMessage(err, 'Não foi possível desfazer. Tente novamente.') })
      resyncAfterConflict(err)
    } finally {
      inFlight.current = false
      setSavingPosition(null)
    }
  }

  async function handleFinish() {
    // Trava síncrona contra duplo clique; a garantia real contra duplicação é a Idempotency-Key.
    if (!id || inFlight.current) return
    inFlight.current = true
    setFinishing(true)
    setFinishError('')
    try {
      const { execution: done, replayed } = await finishExecution(id)
      setFinished(done)
      setExecution(done)
      setOpen(null)
      rest.skip()
      if (!replayed) setSummary(current => current ? { ...current, completionCount: current.completionCount + 1, lastCompletedAt: done.completedAt, inProgress: null } : current)
    } catch (err) {
      // A chave pendente foi mantida: tentar de novo não gera conclusão duplicada.
      setFinishError(errorMessage(err, 'Não foi possível finalizar o treino. Tente novamente.'))
      // Pode ter sido finalizado/alterado em outro aparelho: mostra o estado real.
      getExecution(id).then(current => { if (current) setExecution(current) }).catch(() => undefined)
    } finally {
      inFlight.current = false
      setFinishing(false)
    }
  }

  const back = <BackLink to="/my-workouts" label="Meus treinos" />
  const name = workout?.name ?? summary?.name

  if (error) return <section className="page-section">{back}<StateMessage kind="error" text={error} /></section>
  if (loading && !name) return <section className="page-section">{back}<StateMessage kind="loading" text="Carregando treino..." /></section>

  const doneBefore = (summary?.completionCount ?? 0) > 0
  const totalSets = workout?.exercises.reduce((sum, item) => sum + item.sets, 0)
  const running = execution && execution.status === 'IN_PROGRESS' ? execution : null
  const pending = running ? running.total - running.doneCount : 0
  const currentPosition = running ? firstPending(running) : null
  const currentItem = running?.exercises.find(item => item.position === currentPosition)
  // O descanso sugerido é o do exercício aberto (ou o atual).
  const focusItem = running?.exercises.find(item => item.position === open) ?? currentItem
  const spent = finished ? duration(finished) : null

  return <section className="page-section">
    {back}
    <WorkoutHero
      morphName="student-workout"
      name={name ?? ''}
      status={summary && <span className={`hero-status${doneBefore ? ' done' : ''}`}>
        <SwapIcon active={doneBefore ? 'done' : 'pending'} icons={{ done: <CheckCircle size={16} weight="fill" />, pending: <Barbell size={16} weight="bold" /> }} />
        {doneBefore ? `Concluído ${summary.completionCount}x` : 'Ainda não concluído'}
      </span>}
      stats={[
        { icon: <ListNumbers size={16} weight="bold" />, value: workout ? workout.exercises.length : '–', label: 'exercícios' },
        { icon: <StackSimple size={16} weight="bold" />, value: totalSets ?? '–', label: 'séries' },
        { icon: <CheckCircle size={16} weight="bold" />, value: summary?.lastCompletedAt ? timeAgo(summary.lastCompletedAt) : '–', label: 'última vez' },
      ]}
    />

    {!loading && execution
      ? <section className="home-section">
          <SectionHeader title={finished ? 'Treino registrado' : 'Execução do treino'} />
          <div className={`exec-progress${finished ? ' complete' : ''}`}>
            <div className="exec-progress-row" aria-live="polite">
              <strong>{execution.doneCount} de {execution.total} exercícios {finished ? 'registrados' : 'feitos'}</strong>
              {running && currentItem && <span className="exec-next">Agora: {currentItem.name}</span>}
              {running && !currentItem && <span className="exec-next ready">Tudo registrado · finalize abaixo</span>}
            </div>
            <span className="exec-progress-bar" aria-hidden="true"><span style={{ '--progress': execution.total ? execution.doneCount / execution.total : 0 } as CSSProperties} /></span>
            {running && <small>Iniciado em {formatDateTime(running.startedAt)} · salvo no servidor a cada registro</small>}
          </div>
          <ol className="exec-list" ref={listRef}>
            {execution.exercises.map((item, index) => <ExecutionExercise key={item.position} item={item} index={index + 1} total={execution.total}
                open={!finished && open === item.position}
                current={Boolean(running) && item.position === currentPosition}
                readOnly={!running}
                busy={savingPosition === item.position}
                locked={!running || (savingPosition !== null && savingPosition !== item.position) || finishing}
                error={itemError?.position === item.position ? itemError.text : ''}
                onToggle={() => { if (!finished) setOpen(current => current === item.position ? null : item.position) }}
                onRecord={(reps, note) => handleRecord(item.position, reps, note)}
                onUndo={() => handleUndo(item.position)} />)}
          </ol>
        </section>
      : <section className="home-section">
          <SectionHeader title="Siga a ordem" />
          {workout ? <WorkoutExerciseList items={workout.exercises} /> : <StateMessage kind="loading" text="Carregando exercícios..." />}
        </section>}

    {finished && <section className="finish-summary state-enter" aria-labelledby="finish-title">
      <h2 id="finish-title">Resumo da sessão</h2>
      <dl>
        <div><dt>Exercícios</dt><dd>{finished.doneCount} de {finished.total}</dd></div>
        <div><dt>Séries feitas</dt><dd>{finished.exercises.reduce((sum, item) => sum + (item.performedReps?.length ?? 0), 0)}</dd></div>
        {spent && <div><dt>Duração</dt><dd>{spent}</dd></div>}
      </dl>
      <p className="field-hint">{plural(finished.exercises.filter(item => item.performedReps && (item.performedReps.length !== item.prescribedSets || item.performedReps.some(r => r !== item.prescribedReps))).length, 'exercício diferente', 'exercícios diferentes')} do prescrito.</p>
    </section>}

    {workout && !loading && <section className="complete-panel" aria-live="polite">
      <RestTimer timer={rest} suggested={focusItem?.prescribedRest ?? null} showSuggestion={Boolean(running && focusItem)} />
      {!execution && <>
        {startError && <p className="form-error" role="alert">{startError}</p>}
        <button className="complete-cta-button start" type="button" onClick={handleStart} disabled={starting || workout.exercises.length === 0} aria-busy={starting}>
          {starting ? <span className="spinner" aria-hidden="true" /> : <Play size={22} weight="fill" />}
          <span>{starting ? 'Iniciando...' : 'Iniciar treino'}</span>
        </button>
      </>}
      {execution && <>
        {finishError && !finished && <p className="form-error" role="alert">{finishError}</p>}
        <CompleteAction busy={finishing} error={finishError} completedAt={finished?.completedAt ?? null} onComplete={handleFinish}
          label="Finalizar treino" disabled={pending > 0 || savingPosition !== null}
          hint={pending > 0 ? `Falta${pending > 1 ? 'm' : ''} ${pending} exercício${pending > 1 ? 's' : ''} para finalizar.` : undefined} />
        {finished && <div className="finish-links">
          <Link className="button secondary" to="/my-workouts">Voltar para meus treinos</Link>
          <Link className="button secondary" to="/my-evolution"><ChartLineUp size={17} weight="bold" />Ver evolução</Link>
        </div>}
      </>}
    </section>}
  </section>
}

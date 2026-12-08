import { Archive, ArrowCounterClockwise, Barbell, Check, CheckCircle, CopySimple, FastForward, ListNumbers, PencilSimple, Play, StackSimple, Timer, Trash, XCircle } from '@phosphor-icons/react'
import { CSSProperties, useEffect, useRef, useState } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import BackLink from '../components/BackLink'
import { useConfirm } from '../components/ConfirmDialog'
import FeedbackBanner, { useRouteFeedback } from '../components/FeedbackBanner'
import { clearPlayerState } from '../components/player/usePlayerClock'
import { OriginBadge } from '../components/WorkoutCard'
import SectionHeader from '../components/SectionHeader'
import StateMessage from '../components/StateMessage'
import SwapIcon from '../components/SwapIcon'
import WorkoutExerciseList from '../components/WorkoutExerciseList'
import WorkoutHero from '../components/WorkoutHero'
import { errorMessage } from '../services/api'
import {
  archiveMyWorkout, cancelExecution, deleteMyWorkout, duplicateMyWorkout, Execution, getExecution, getMyWorkout,
  listMyWorkouts, restoreMyWorkout, startExecution, WorkoutDetail, WorkoutSummary,
} from '../services/workouts'
import { formatRestShort, plural } from '../utils/format'
import { timeAgo } from '../utils/visual'

const isOpen = (item: Execution['exercises'][number]) => !item.done && !item.skipped

/** "4 exercícios · 16 séries · descanso 30s–1min" (só dados da prescrição). */
function prescriptionSummary(workout: WorkoutDetail) {
  const sets = workout.exercises.reduce((sum, item) => sum + item.sets, 0)
  const rests = workout.exercises.map(item => item.restSeconds).filter((value): value is number => value != null && value > 0)
  const min = Math.min(...rests)
  const max = Math.max(...rests)
  const rest = rests.length === 0 ? 'descanso livre' : min === max ? `descanso ${formatRestShort(min)}` : `descanso ${formatRestShort(min)}–${formatRestShort(max)}`
  return `${plural(workout.exercises.length, 'exercício')} · ${plural(sets, 'série')} · ${rest}`
}

/**
 * Treino na visão do aluno (STEP-16). v1.2.x: a execução acontece no Workout Player (/my-workouts/:id/play).
 * Aqui ficam a prescrição, as ações do treino e o acesso ao player: "Iniciar treino" (cria ou retoma a sessão no
 * servidor e abre o player) ou, com uma sessão em andamento, o resumo do progresso e "Continuar treino".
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
  const [starting, setStarting] = useState(false)
  const [startError, setStartError] = useState('')
  const [cancelError, setCancelError] = useState('')
  const inFlight = useRef(false)
  const navigate = useNavigate()
  const [feedback, setFeedback] = useRouteFeedback()
  const [confirm, confirmDialog] = useConfirm()
  const [acting, setActing] = useState(false)
  const [actionError, setActionError] = useState('')

  useEffect(() => {
    if (!id) return
    let active = true
    // O resumo (conclusões anteriores) é complementar: se falhar, o treino continua utilizável.
    Promise.all([getMyWorkout(id), getExecution(id), listMyWorkouts().catch(() => [] as WorkoutSummary[])])
      .then(([item, current, list]) => {
        if (!active) return
        setWorkout(item)
        setExecution(current)
        setSummary(existing => list.find(w => w.id === item.id) ?? existing)
      })
      .catch(err => { if (active) setError(errorMessage(err, 'Não foi possível carregar o treino.')) })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [id])

  /** Cria a sessão no servidor (ou devolve a que já está em andamento: nunca duplica) e abre o player. */
  async function handleStart() {
    if (!id || inFlight.current) return
    inFlight.current = true
    setStarting(true)
    setStartError('')
    try {
      await startExecution(id)
      navigate(`/my-workouts/${id}/play`)
    } catch (err) {
      setStartError(errorMessage(err, 'Não foi possível iniciar o treino. Tente novamente.'))
    } finally {
      inFlight.current = false
      setStarting(false)
    }
  }

  async function handleCancelExecution() {
    if (!id || inFlight.current || !execution) return
    if (!await confirm({ title: 'Descartar este treino em andamento?', message: 'As séries registradas nesta sessão ficam guardadas como sessão cancelada e não contam no histórico nem na evolução.', confirmLabel: 'Descartar sessão', cancelLabel: 'Continuar treinando', tone: 'danger' })) return
    inFlight.current = true
    setCancelError('')
    try {
      await cancelExecution(id)
      clearPlayerState(execution.id)
      setExecution(null)
      setSummary(current => current ? { ...current, inProgress: null } : current)
      setFeedback({ text: 'Sessão descartada. Nada foi registrado no histórico.' })
    } catch (err) {
      setCancelError(errorMessage(err, 'Não foi possível descartar a sessão.'))
      getExecution(id).then(setExecution).catch(() => undefined)
    } finally {
      inFlight.current = false
    }
  }

  async function workoutAction(kind: 'duplicate' | 'archive' | 'restore' | 'delete') {
    if (!id || acting || !workout) return
    if (kind === 'archive' && !await confirm({ title: 'Arquivar este treino?', message: 'Ele sai da sua lista, mas o histórico continua. Você pode restaurar quando quiser.', confirmLabel: 'Arquivar' })) return
    if (kind === 'delete' && !await confirm({ title: 'Excluir este treino de vez?', message: 'Só é possível porque ele ainda não tem nenhum registro de execução. Não dá para desfazer.', confirmLabel: 'Excluir', tone: 'danger' })) return
    setActing(true)
    setActionError('')
    try {
      if (kind === 'duplicate') {
        const copy = await duplicateMyWorkout(id)
        navigate(`/my-workouts/${copy.id}`, { state: { feedback: 'Cópia criada. Ela é sua: edite como quiser.' } })
      } else if (kind === 'archive') {
        await archiveMyWorkout(id)
        navigate('/my-workouts', { state: { feedback: `"${workout.name}" foi arquivado.` } })
      } else if (kind === 'restore') {
        setWorkout(await restoreMyWorkout(id))
        setFeedback({ text: 'Treino restaurado.' })
      } else {
        await deleteMyWorkout(id)
        navigate('/my-workouts', { replace: true, state: { feedback: `"${workout.name}" foi excluído.` } })
      }
    } catch (err) {
      setActionError(errorMessage(err, 'Não foi possível concluir a ação.'))
    } finally {
      setActing(false)
    }
  }

  const back = <BackLink to="/my-workouts" label="Meus treinos" />
  const name = workout?.name ?? summary?.name

  if (error) return <section className="page-section">{back}<StateMessage kind="error" text={error} /></section>
  if (loading && !name) return <section className="page-section">{back}<StateMessage kind="loading" text="Carregando treino..." /></section>

  const doneBefore = (summary?.completionCount ?? 0) > 0
  const totalSets = workout?.exercises.reduce((sum, item) => sum + item.sets, 0)
  const running = execution && execution.status === 'IN_PROGRESS' ? execution : null
  const access = workout?.access
  const executable = access ? access.executable && workout?.active !== false : true
  const resolved = running ? running.exercises.filter(item => !isOpen(item)).length : 0
  const current = running?.exercises.find(isOpen)

  return <section className="page-section workout-detail-page">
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
    <FeedbackBanner feedback={feedback} onDismiss={() => setFeedback(null)} />
    {workout && <div className="workout-meta-bar">
      <OriginBadge origin={workout.origin} authorName={workout.authorName} linkActive={access?.linkActive} />
      {workout.description && <p className="workout-description">{workout.description}</p>}
      {access && !access.linkActive && <p className="notice-inline">Vínculo encerrado: este treino fica só para consulta. Duplique para continuar usando.</p>}
      {workout.active === false && <p className="notice-inline">Treino arquivado: restaure para voltar a executar.</p>}
      {!running && <div className="workout-actions" role="group" aria-label="Ações do treino">
        {access?.editable && workout.active && <Link className="button secondary small" to={`/my-workouts/${workout.id}/edit`}><PencilSimple size={15} weight="bold" />Editar</Link>}
        <button className="button secondary small" type="button" onClick={() => workoutAction('duplicate')} disabled={acting}><CopySimple size={15} weight="bold" />Duplicar</button>
        {access?.editable && workout.active && <button className="button secondary small" type="button" onClick={() => workoutAction('archive')} disabled={acting}><Archive size={15} weight="bold" />Arquivar</button>}
        {access?.editable && !workout.active && <button className="button secondary small" type="button" onClick={() => workoutAction('restore')} disabled={acting}><ArrowCounterClockwise size={15} weight="bold" />Restaurar</button>}
        {access?.editable && (summary?.completionCount ?? 0) === 0 && <button className="button secondary small danger-text" type="button" onClick={() => workoutAction('delete')} disabled={acting}><Trash size={15} weight="bold" />Excluir</button>}
      </div>}
      {actionError && <p className="form-error" role="alert">{actionError}</p>}
    </div>}

    {running && <section className="home-section running-session" aria-labelledby="running-title">
      <div className="running-card">
        <div className="running-card-copy">
          <p className="running-eyebrow"><Timer size={15} weight="bold" aria-hidden="true" />Treino em andamento · iniciado {timeAgo(running.startedAt)}</p>
          <h2 id="running-title">{resolved} de {plural(running.total, 'exercício')} {resolved === 1 ? 'resolvido' : 'resolvidos'}</h2>
          <p>{current ? `Agora: ${current.name}.` : 'Tudo registrado: finalize no player.'} Cada série fica salva no servidor assim que você confirma.</p>
          <span className="running-bar" aria-hidden="true"><span style={{ '--progress': running.total ? resolved / running.total : 0 } as CSSProperties} /></span>
        </div>
        <Link className="button running-cta" to={`/my-workouts/${id}/play`}><Play size={20} weight="fill" />Continuar treino</Link>
      </div>
      <ol className="running-list">
        {running.exercises.map((item, index) => {
          const saved = item.sets?.length ?? 0
          return <li key={item.position} className={item.done ? 'done' : item.skipped ? 'skipped' : item === current ? 'current' : ''}>
            <span className="running-mark" aria-hidden="true">{item.done ? <Check size={13} weight="bold" /> : item.skipped ? <FastForward size={12} weight="bold" /> : index + 1}</span>
            <span className="running-name">{item.name}</span>
            <small>{item.done ? `Feito · ${plural(saved, 'série')}` : item.skipped ? 'Não feito' : saved > 0 ? `${saved} de ${item.prescribedSets} séries` : `${item.prescribedSets} × ${item.prescribedReps}`}</small>
          </li>
        })}
      </ol>
      <button className="button secondary small danger-text exec-cancel" type="button" onClick={handleCancelExecution}><XCircle size={16} weight="bold" />Descartar sessão</button>
      {cancelError && <p className="form-error" role="alert">{cancelError}</p>}
    </section>}

    {!running && <section className="home-section">
      <SectionHeader title="Siga a ordem" />
      {workout ? <WorkoutExerciseList items={workout.exercises} /> : <StateMessage kind="loading" text="Carregando exercícios..." />}
    </section>}

    {workout && !loading && !running && executable && <section className="start-panel" aria-label="Iniciar treino">
      <div className="start-panel-copy">
        <strong>Pronto para começar?</strong>
        <small>{prescriptionSummary(workout)}</small>
      </div>
      {startError && <p className="form-error" role="alert">{startError}</p>}
      <button className="complete-cta-button start" type="button" onClick={handleStart} disabled={starting || workout.exercises.length === 0} aria-busy={starting}>
        {starting ? <span className="spinner" aria-hidden="true" /> : <Play size={22} weight="fill" />}
        <span>{starting ? 'Iniciando...' : 'Iniciar treino'}</span>
      </button>
    </section>}
    {confirmDialog}
  </section>
}

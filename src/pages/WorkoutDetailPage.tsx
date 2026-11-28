import { Archive, ArrowCounterClockwise, CheckCircle, ClockCounterClockwise, CopySimple, ListNumbers, PencilSimple, StackSimple, Trash } from '@phosphor-icons/react'
import { useEffect, useState } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import BackLink, { useBackTarget } from '../components/BackLink'
import { useConfirm } from '../components/ConfirmDialog'
import FeedbackBanner, { useRouteFeedback } from '../components/FeedbackBanner'
import StateMessage from '../components/StateMessage'
import StudentAvatar from '../components/StudentAvatar'
import SectionHeader from '../components/SectionHeader'
import SwapIcon from '../components/SwapIcon'
import WorkoutExerciseList from '../components/WorkoutExerciseList'
import WorkoutHero from '../components/WorkoutHero'
import { errorMessage } from '../services/api'
import { archiveWorkout, deleteWorkoutPermanently, Execution, getWorkout, listWorkoutExecutions, listWorkoutSessions, restoreWorkout, WorkoutDetail, WorkoutSession, WorkoutSummary } from '../services/workouts'
import { formatDate, formatDateTime } from '../utils/format'
import { timeAgo } from '../utils/visual'

type Busy = 'archive' | 'restore' | 'delete' | null

/**
 * Treino na visão do personal: exercícios + histórico de conclusões do aluno (STEP-21).
 * Ações (v0.1.7): Editar; Arquivar/Restaurar (reversível, histórico preservado); Excluir (só sem conclusões).
 */
export default function WorkoutDetailPage() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const back = useBackTarget({ to: '/workouts', label: 'Treinos' })
  // Resumo vindo da lista: o cabeçalho aparece na hora, sem esperar a API.
  const preview = (useLocation().state as { preview?: WorkoutSummary } | null)?.preview
  const [workout, setWorkout] = useState<WorkoutDetail | null>(null)
  const [sessions, setSessions] = useState<WorkoutSession[]>([])
  // Detalhe por exercício (v0.1.8), por conclusão. Conclusões antigas não têm: aparecem só com a data.
  const [executions, setExecutions] = useState<Map<number, Execution>>(new Map())
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [reloadKey, setReloadKey] = useState(0)
  const [feedback, setFeedback] = useRouteFeedback()
  const [busy, setBusy] = useState<Busy>(null)
  const [showAllSessions, setShowAllSessions] = useState(false)
  const [confirm, confirmDialog] = useConfirm()

  useEffect(() => {
    if (!id) return
    let active = true
    setLoading(true)
    setError('')
    Promise.all([getWorkout(id), listWorkoutSessions(id), listWorkoutExecutions(id).catch(() => [] as Execution[])])
      .then(([item, list, details]) => {
        if (!active) return
        setWorkout(item)
        setSessions(list)
        setExecutions(new Map(details.filter(e => e.sessionId !== null).map(e => [e.sessionId as number, e])))
      })
      .catch(err => { if (active) setError(errorMessage(err, 'Não foi possível carregar o treino.')) })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [id, reloadKey])

  async function handleArchive() {
    if (!workout || busy) return
    const confirmed = await confirm({
      title: `Arquivar ${workout.name}?`,
      message: 'O aluno deixa de ver este treino. Você continua consultando aqui e em Treinos › Arquivados, com o histórico de conclusões. Dá para restaurar depois.',
      confirmLabel: 'Arquivar treino',
    })
    if (!confirmed) return
    setBusy('archive')
    setFeedback(null)
    try {
      await archiveWorkout(workout.id)
      setWorkout({ ...workout, active: false })
      setFeedback({ text: 'Treino arquivado. O aluno não o vê mais; o histórico continua aqui.' })
    } catch (err) {
      setFeedback({ text: errorMessage(err, 'Não foi possível arquivar o treino.'), tone: 'error' })
    } finally {
      setBusy(null)
    }
  }

  async function handleRestore() {
    if (!workout || busy) return
    setBusy('restore')
    setFeedback(null)
    try {
      setWorkout(await restoreWorkout(workout.id))
      setFeedback({ text: 'Treino restaurado. O aluno volta a vê-lo.' })
    } catch (err) {
      setFeedback({ text: errorMessage(err, 'Não foi possível restaurar o treino.'), tone: 'error' })
    } finally {
      setBusy(null)
    }
  }

  async function handleDelete() {
    if (!workout || busy || sessions.length > 0) return
    const confirmed = await confirm({
      title: `Excluir ${workout.name} definitivamente?`,
      message: 'O treino e seus exercícios saem do StepUp e isso não pode ser desfeito. Ele nunca foi concluído, então nenhum histórico é perdido.',
      confirmLabel: 'Excluir treino',
      tone: 'danger',
    })
    if (!confirmed) return
    setBusy('delete')
    setFeedback(null)
    try {
      await deleteWorkoutPermanently(workout.id)
      navigate(back.to === '/workouts' ? '/workouts' : `/students/${workout.studentId}`, { state: { feedback: `Treino ${workout.name} excluído.` } })
    } catch (err) {
      // 409: alguém concluiu o treino nesse meio-tempo; recarrega para mostrar o histórico.
      setFeedback({ text: errorMessage(err, 'Não foi possível excluir o treino.'), tone: 'error' })
      setBusy(null)
      setReloadKey(key => key + 1)
    }
  }

  const head = workout ?? (preview && String(preview.id) === id ? preview : null)
  if (error) return <section className="page-section"><BackLink {...back} /><StateMessage kind="error" text={error} onRetry={() => setReloadKey(key => key + 1)} /></section>
  if (!head) return <section className="page-section"><BackLink {...back} /><StateMessage kind="loading" text="Carregando treino..." /></section>

  const visibleSessions = showAllSessions ? sessions : sessions.slice(0, 5)
  const done = sessions.length > 0
  const active = workout ? workout.active : head.active

  return <section className="page-section">
    <BackLink {...back} />
    <FeedbackBanner feedback={feedback} onDismiss={() => setFeedback(null)} />
    <WorkoutHero
      name={head.name}
      status={workout && (active
        ? <span className={`hero-status${done ? ' done' : ''}`}>
            <SwapIcon active={done ? 'done' : 'pending'} icons={{ done: <CheckCircle size={16} weight="fill" />, pending: <ClockCounterClockwise size={16} weight="bold" /> }} />
            {done ? `${sessions.length}x concluído` : 'Pendente'}
          </span>
        : <span className="hero-status off"><Archive size={16} weight="bold" aria-hidden="true" />Arquivado</span>)}
      stats={[
        { icon: <ListNumbers size={16} weight="bold" />, value: workout ? workout.exercises.length : '–', label: 'exercícios' },
        { icon: <StackSimple size={16} weight="bold" />, value: workout ? workout.exercises.reduce((sum, item) => sum + item.sets, 0) : '–', label: 'séries' },
        { icon: <CheckCircle size={16} weight="bold" />, value: loading ? '–' : sessions.length, label: 'conclusões' },
      ]}
    >
      <div className="hero-person">
        <StudentAvatar name={head.studentName} />
        <span>
          <Link to={`/students/${head.studentId}`}>{head.studentName}</Link>
          <small>Atribuído em {formatDate(head.createdAt)}</small>
        </span>
      </div>
    </WorkoutHero>

    {workout && <div className="workout-actions">
      <Link className="button secondary" to={`/workouts/${workout.id}/edit`}><PencilSimple size={18} />Editar treino</Link>
      {workout.active
        ? <button className="button secondary" type="button" onClick={handleArchive} disabled={busy !== null}>{busy === 'archive' ? <span className="spinner" aria-hidden="true" /> : <Archive size={18} />}Arquivar</button>
        : <button className="button" type="button" onClick={handleRestore} disabled={busy !== null}>{busy === 'restore' ? <span className="spinner" aria-hidden="true" /> : <ArrowCounterClockwise size={18} />}Restaurar</button>}
      {done && <Link className="button secondary" to={`/workouts/new?from=${workout.id}`}><CopySimple size={18} />Criar cópia</Link>}
    </div>}
    {workout && !workout.active && <p className="archived-note" role="note"><Archive size={18} weight="duotone" aria-hidden="true" />Arquivado: o aluno não vê este treino. Restaure para devolvê-lo.</p>}

    {loading || !workout
      ? <div className="home-section"><StateMessage kind="loading" text="Carregando exercícios e conclusões..." /></div>
      : <div className="detail-layout">
          <section className="home-section detail-main">
            <SectionHeader title={`Exercícios (${workout.exercises.length})`} />
            <WorkoutExerciseList items={workout.exercises} />
          </section>

          <section className="home-section detail-side">
            <SectionHeader title={`Conclusões (${sessions.length})`} />
            {sessions.length === 0
              ? <div className="side-empty"><ClockCounterClockwise size={22} weight="duotone" aria-hidden="true" /><p>O aluno ainda não concluiu este treino.</p></div>
              : <>
                  <ol className="timeline">
                    {visibleSessions.map(session => <li key={session.id}>
                      <span className="timeline-dot" aria-hidden="true"><CheckCircle size={14} weight="fill" /></span>
                      <span className="timeline-copy">
                        <strong>Concluído em {formatDateTime(session.completedAt)}</strong>
                        <small>{timeAgo(session.completedAt)}{executions.has(session.id) ? '' : ' · sem detalhe por exercício'}</small>
                        {executions.has(session.id) && <details className="session-detail">
                          <summary>Ver exercícios registrados</summary>
                          <ul>
                            {executions.get(session.id)!.exercises.map(item => <li key={item.position}>
                              <span>{item.position}. {item.name}</span>
                              <b>{item.performedReps ? `${item.performedReps.join(' · ')} reps` : '—'}</b>
                              <small>prescrito {item.prescribedSets}×{item.prescribedReps}{item.note ? ` · “${item.note}”` : ''}</small>
                            </li>)}
                          </ul>
                        </details>}
                      </span>
                    </li>)}
                  </ol>
                  {sessions.length > 5 && <button className="button secondary session-more" type="button" onClick={() => setShowAllSessions(value => !value)}>{showAllSessions ? 'Mostrar menos' : `Ver todas (${sessions.length})`}</button>}
                </>}
          </section>
        </div>}

    {workout && <section className="danger-zone" aria-label="Excluir treino">
      {done
        ? <p><strong>Excluir não está disponível:</strong> este treino tem {sessions.length === 1 ? '1 conclusão registrada' : `${sessions.length} conclusões registradas`}. Arquive para tirá-lo do aluno sem perder o histórico.</p>
        : <p>Nunca concluído: pode ser excluído definitivamente.</p>}
      <button className="button secondary danger-text" type="button" onClick={handleDelete} disabled={busy !== null || done} aria-disabled={done}>
        {busy === 'delete' ? <span className="spinner" aria-hidden="true" /> : <Trash size={17} />}{busy === 'delete' ? 'Excluindo...' : 'Excluir treino'}
      </button>
    </section>}
    {confirmDialog}
  </section>
}

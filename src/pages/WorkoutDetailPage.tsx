import { CheckCircle, ClockCounterClockwise, ListNumbers, StackSimple, Trash } from '@phosphor-icons/react'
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
import { deleteWorkout, getWorkout, listWorkoutSessions, WorkoutDetail, WorkoutSession, WorkoutSummary } from '../services/workouts'
import { formatDate, formatDateTime } from '../utils/format'
import { timeAgo } from '../utils/visual'

/** Treino na visão do personal: exercícios + histórico de conclusões do aluno (STEP-21). */
export default function WorkoutDetailPage() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const back = useBackTarget({ to: '/workouts', label: 'Treinos' })
  // Resumo vindo da lista: o cabeçalho aparece na hora e recebe a expansão do item clicado.
  const preview = (useLocation().state as { preview?: WorkoutSummary } | null)?.preview
  const [workout, setWorkout] = useState<WorkoutDetail | null>(null)
  const [sessions, setSessions] = useState<WorkoutSession[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [reloadKey, setReloadKey] = useState(0)
  const [feedback, setFeedback] = useRouteFeedback()
  const [deleting, setDeleting] = useState(false)
  const [showAllSessions, setShowAllSessions] = useState(false)
  const [confirm, confirmDialog] = useConfirm()

  useEffect(() => {
    if (!id) return
    let active = true
    setLoading(true)
    setError('')
    Promise.all([getWorkout(id), listWorkoutSessions(id)])
      .then(([item, list]) => { if (active) { setWorkout(item); setSessions(list) } })
      .catch(err => { if (active) setError(errorMessage(err, 'Não foi possível carregar o treino.')) })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [id, reloadKey])

  async function handleDeactivate() {
    if (!workout || deleting) return
    const confirmed = await confirm({ title: `Desativar ${workout.name}?`, message: 'O aluno deixa de ver este treino. O histórico de conclusões continua disponível.', confirmLabel: 'Desativar treino', tone: 'danger' })
    if (!confirmed) return
    setDeleting(true)
    setFeedback(null)
    try {
      await deleteWorkout(workout.id)
      // Volta para onde o treino desativado é listado: lista de treinos ou perfil do aluno.
      navigate(back.to === '/workouts' ? '/workouts' : `/students/${workout.studentId}`, { state: { feedback: `Treino ${workout.name} desativado.` } })
    } catch (err) {
      setFeedback({ text: errorMessage(err, 'Não foi possível desativar o treino.'), tone: 'error' })
      setDeleting(false)
    }
  }

  const head = workout ?? (preview && String(preview.id) === id ? preview : null)
  if (error) return <section className="page-section"><BackLink {...back} /><StateMessage kind="error" text={error} onRetry={() => setReloadKey(key => key + 1)} /></section>
  if (!head) return <section className="page-section"><BackLink {...back} /><StateMessage kind="loading" text="Carregando treino..." /></section>

  const visibleSessions = showAllSessions ? sessions : sessions.slice(0, 5)
  const done = sessions.length > 0
  const active = workout ? workout.active : true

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
        : <span className="hero-status off">Desativado</span>)}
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
                      <span className="timeline-copy"><strong>Concluído em {formatDateTime(session.completedAt)}</strong><small>{timeAgo(session.completedAt)}</small></span>
                    </li>)}
                  </ol>
                  {sessions.length > 5 && <button className="button secondary session-more" type="button" onClick={() => setShowAllSessions(value => !value)}>{showAllSessions ? 'Mostrar menos' : `Ver todas (${sessions.length})`}</button>}
                </>}
          </section>
        </div>}

    {workout?.active && <section className="danger-zone">
      <p>O aluno deixa de ver o treino; o histórico fica.</p>
      <button className="button secondary danger-text" type="button" onClick={handleDeactivate} disabled={deleting}>{deleting ? <span className="spinner" aria-hidden="true" /> : <Trash size={17} />}{deleting ? 'Desativando...' : 'Desativar treino'}</button>
    </section>}
    {confirmDialog}
  </section>
}

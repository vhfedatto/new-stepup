import { CheckCircle } from '@phosphor-icons/react'
import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import BackLink, { useBackTarget } from '../components/BackLink'
import { useConfirm } from '../components/ConfirmDialog'
import FeedbackBanner, { useRouteFeedback } from '../components/FeedbackBanner'
import StateMessage from '../components/StateMessage'
import StudentAvatar from '../components/StudentAvatar'
import SectionHeader from '../components/SectionHeader'
import WorkoutExerciseList from '../components/WorkoutExerciseList'
import { errorMessage } from '../services/api'
import { deleteWorkout, getWorkout, listWorkoutSessions, WorkoutDetail, WorkoutSession } from '../services/workouts'
import { formatDate, formatDateTime, plural } from '../utils/format'

/** Treino na visão do personal: exercícios + histórico de conclusões do aluno (STEP-21). */
export default function WorkoutDetailPage() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const back = useBackTarget({ to: '/workouts', label: 'Treinos' })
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

  if (loading) return <section className="page-section"><StateMessage kind="loading" text="Carregando treino..." /></section>
  if (error || !workout) return <section className="page-section"><BackLink {...back} /><StateMessage kind="error" text={error || 'Treino não encontrado.'} onRetry={() => setReloadKey(key => key + 1)} /></section>

  const visibleSessions = showAllSessions ? sessions : sessions.slice(0, 5)

  return <section className="page-section">
    <BackLink {...back} />
    <FeedbackBanner feedback={feedback} onDismiss={() => setFeedback(null)} />
    <header className="workout-hero">
      <h1>{workout.name}</h1>
      <div className="workout-hero-student">
        <StudentAvatar name={workout.studentName} />
        <span className="student-copy">
          <Link className="inline-link" to={`/students/${workout.studentId}`}>{workout.studentName}</Link>
          <small>Atribuído em {formatDate(workout.createdAt)}</small>
        </span>
      </div>
      <div className="workout-hero-meta">
        <span className="chip">{plural(workout.exercises.length, 'exercício')}</span>
        {!workout.active && <span className="status-pill">Desativado</span>}
        {workout.active && <span className={`chip${sessions.length ? ' chip-done' : ''}`}>{sessions.length ? `${sessions.length}x concluído` : 'Pendente'}</span>}
      </div>
    </header>

    <section className="home-section">
      <SectionHeader title={`Conclusões (${sessions.length})`} />
      {sessions.length === 0
        ? <div className="home-student-list"><p className="inline-state">O aluno ainda não concluiu este treino.</p></div>
        : <>
            <ul className="session-list">
              {visibleSessions.map(session => <li key={session.id}><CheckCircle size={18} weight="fill" />Concluído em {formatDateTime(session.completedAt)}</li>)}
            </ul>
            {sessions.length > 5 && <button className="button secondary session-more" type="button" onClick={() => setShowAllSessions(value => !value)}>{showAllSessions ? 'Mostrar menos' : `Ver todas (${sessions.length})`}</button>}
          </>}
    </section>

    <section className="home-section">
      <SectionHeader title={`Exercícios (${workout.exercises.length})`} />
      <WorkoutExerciseList items={workout.exercises} />
    </section>

    {workout.active && <section className="danger-zone">
      <p>Desativar remove o treino da lista do aluno. O histórico de conclusões continua disponível.</p>
      <button className="button secondary danger-text" type="button" onClick={handleDeactivate} disabled={deleting}>{deleting && <span className="spinner" aria-hidden="true" />}{deleting ? 'Desativando...' : 'Desativar treino'}</button>
    </section>}
    {confirmDialog}
  </section>
}

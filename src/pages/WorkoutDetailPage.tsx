import { CheckCircle } from '@phosphor-icons/react'
import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import BackLink, { useBackTarget } from '../components/BackLink'
import FeedbackBanner, { useRouteFeedback } from '../components/FeedbackBanner'
import PageHeader from '../components/PageHeader'
import SectionHeader from '../components/SectionHeader'
import WorkoutExerciseList from '../components/WorkoutExerciseList'
import { errorMessage } from '../services/api'
import { deleteWorkout, getWorkout, listWorkoutSessions, WorkoutDetail, WorkoutSession } from '../services/workouts'
import { formatDateTime } from '../utils/format'

/** Treino na visão do personal: exercícios + histórico de conclusões do aluno (STEP-21). */
export default function WorkoutDetailPage() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const back = useBackTarget({ to: '/workouts', label: 'Treinos' })
  const [workout, setWorkout] = useState<WorkoutDetail | null>(null)
  const [sessions, setSessions] = useState<WorkoutSession[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [feedback, setFeedback] = useRouteFeedback()
  const [deleting, setDeleting] = useState(false)

  useEffect(() => {
    if (!id) return
    let active = true
    Promise.all([getWorkout(id), listWorkoutSessions(id)])
      .then(([item, list]) => { if (active) { setWorkout(item); setSessions(list) } })
      .catch(err => { if (active) setError(errorMessage(err, 'Não foi possível carregar o treino.')) })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [id])

  async function handleDeactivate() {
    if (!workout || !window.confirm(`Desativar o treino ${workout.name}? O aluno deixa de vê-lo; o histórico de conclusões continua disponível.`)) return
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

  if (loading) return <section className="page-section"><div className="state-message"><p>Carregando treino...</p></div></section>
  if (error || !workout) return <section className="page-section"><BackLink {...back} /><div className="state-message error-state" role="alert"><p>{error || 'Treino não encontrado.'}</p></div></section>

  return <section className="page-section">
    <BackLink {...back} />
    <PageHeader title={workout.name} action={workout.active && <button className="button secondary danger-text" type="button" onClick={handleDeactivate} disabled={deleting}>{deleting ? 'Desativando...' : 'Desativar treino'}</button>} />
    <FeedbackBanner feedback={feedback} onDismiss={() => setFeedback(null)} />
    <p className="page-subtitle">
      Aluno: <Link className="inline-link" to={`/students/${workout.studentId}`}>{workout.studentName}</Link> · criado em {formatDateTime(workout.createdAt)}
      {!workout.active && <span className="status-pill">Desativado</span>}
      {workout.active && <span className={`chip${sessions.length ? ' chip-done' : ''}`}>{sessions.length ? `${sessions.length}x concluído` : 'Pendente'}</span>}
    </p>

    <section className="home-section">
      <SectionHeader title={`Exercícios (${workout.exercises.length})`} />
      <WorkoutExerciseList items={workout.exercises} />
    </section>

    <section className="home-section">
      <SectionHeader title={`Conclusões (${sessions.length})`} />
      {sessions.length === 0
        ? <div className="home-student-list"><p className="inline-state">O aluno ainda não concluiu este treino.</p></div>
        : <ul className="session-list">
            {sessions.map(session => <li key={session.id}><CheckCircle size={18} weight="duotone" />Concluído em {formatDateTime(session.completedAt)}</li>)}
          </ul>}
    </section>
  </section>
}

import { ArrowRight, Barbell, CheckCircle } from '@phosphor-icons/react'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import SectionHeader from '../components/SectionHeader'
import WorkoutSummaryList from '../components/WorkoutSummaryList'
import { errorMessage } from '../services/api'
import { getSession } from '../services/session'
import { listMyWorkouts, WorkoutSummary } from '../services/workouts'
import { completionLabel } from '../utils/format'

/**
 * Próximo da fila: primeiro um treino ainda não feito; se todos já foram feitos,
 * o que está há mais tempo sem conclusão (rodízio A/B/C). Só usa dados da API.
 */
function nextWorkout(workouts: WorkoutSummary[]) {
  const pending = workouts.find(w => w.completionCount === 0)
  if (pending) return pending
  return [...workouts].sort((a, b) => (a.lastCompletedAt ?? '').localeCompare(b.lastCompletedAt ?? ''))[0]
}

/** Início do aluno: treinos atribuídos pelo personal (STEP-16). */
export default function MyWorkouts() {
  const [workouts, setWorkouts] = useState<WorkoutSummary[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const firstName = getSession()?.user.name.split(' ')[0] ?? ''

  useEffect(() => {
    let active = true
    listMyWorkouts()
      .then(items => { if (active) setWorkouts(items) })
      .catch(err => { if (active) setError(errorMessage(err, 'Não foi possível carregar seus treinos.')) })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [])

  const next = workouts.length > 0 ? nextWorkout(workouts) : undefined
  const doneCount = workouts.filter(w => w.completionCount > 0).length

  return <section className="home-page">
    <header className="home-greeting">
      <h1>Olá, {firstName}</h1>
      {!loading && !error && workouts.length > 0 && <p>{doneCount} de {workouts.length} treinos já concluídos</p>}
    </header>

    {next && <Link className="next-workout" to={`/my-workouts/${next.id}`}>
      <span className="next-workout-icon" aria-hidden="true">{next.completionCount > 0 ? <CheckCircle size={24} weight="duotone" /> : <Barbell size={24} weight="duotone" />}</span>
      <span className="next-workout-copy">
        <small>Próximo treino</small>
        <strong>{next.name}</strong>
        <span>{completionLabel(next.completionCount, next.lastCompletedAt)}</span>
      </span>
      <span className="next-workout-go">Abrir <ArrowRight size={18} weight="bold" aria-hidden="true" /></span>
    </Link>}

    <section className="home-section">
      <SectionHeader title="Meus treinos" />
      {loading && <div className="state-message"><p>Carregando treinos...</p></div>}
      {!loading && error && <div className="state-message error-state" role="alert"><p>{error}</p></div>}
      {!loading && !error && workouts.length === 0 && <div className="state-message"><h2>Nenhum treino por enquanto</h2><p>Quando seu personal atribuir um treino, ele aparece aqui.</p></div>}
      {!loading && !error && workouts.length > 0 && <WorkoutSummaryList workouts={workouts} linkTo={w => `/my-workouts/${w.id}`} />}
    </section>
  </section>
}

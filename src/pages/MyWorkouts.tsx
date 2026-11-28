import { ArrowRight, Barbell, CheckCircle } from '@phosphor-icons/react'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import SectionHeader from '../components/SectionHeader'
import WorkoutCard, { exercisePreview } from '../components/WorkoutCard'
import { errorMessage } from '../services/api'
import { getSession } from '../services/session'
import { getMyWorkout, listMyWorkouts, WorkoutDetail, WorkoutSummary } from '../services/workouts'
import { completionLabel, plural } from '../utils/format'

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
  // Exercícios de cada treino (GET /me/workouts/{id}); null = não carregou, o card segue sem a contagem.
  const [details, setDetails] = useState<Record<number, WorkoutDetail | null>>({})
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const firstName = getSession()?.user.name.split(' ')[0] ?? ''

  useEffect(() => {
    let active = true
    listMyWorkouts()
      .then(items => {
        if (!active) return
        setWorkouts(items)
        items.forEach(item => {
          getMyWorkout(item.id)
            .then(detail => { if (active) setDetails(current => ({ ...current, [item.id]: detail })) })
            .catch(() => { if (active) setDetails(current => ({ ...current, [item.id]: null })) })
        })
      })
      .catch(err => { if (active) setError(errorMessage(err, 'Não foi possível carregar seus treinos.')) })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [])

  const next = workouts.length > 0 ? nextWorkout(workouts) : undefined
  const nextDetail = next ? details[next.id] : undefined
  const doneCount = workouts.filter(w => w.completionCount > 0).length

  return <section className="home-page">
    <header className="home-greeting">
      <h1>Olá, {firstName}</h1>
      {!loading && !error && workouts.length > 0 && <p>Treinos concluídos: {doneCount} de {workouts.length}</p>}
    </header>

    {next && <Link className="next-workout" to={`/my-workouts/${next.id}`}>
      <span className="next-workout-icon" aria-hidden="true">{next.completionCount > 0 ? <CheckCircle size={24} weight="duotone" /> : <Barbell size={24} weight="duotone" />}</span>
      <span className="next-workout-copy">
        <small>Próximo treino</small>
        <strong>{next.name}</strong>
        <span>{nextDetail ? `${plural(nextDetail.exercises.length, 'exercício')} · ${exercisePreview(nextDetail)}` : completionLabel(next.completionCount, next.lastCompletedAt)}</span>
      </span>
      <span className="next-workout-go">Abrir <ArrowRight size={18} weight="bold" aria-hidden="true" /></span>
    </Link>}

    <section className="home-section">
      <SectionHeader title="Meus treinos" />
      {loading && <div className="workout-card-list" aria-busy="true">{[0, 1].map(i => <div className="workout-card skeleton" key={i} />)}</div>}
      {!loading && error && <div className="state-message error-state" role="alert"><p>{error}</p></div>}
      {!loading && !error && workouts.length === 0 && <div className="state-message"><h2>Nenhum treino por enquanto</h2><p>Quando seu personal atribuir um treino, ele aparece aqui.</p></div>}
      {!loading && !error && workouts.length > 0 && <div className="workout-card-list" role="list">
        {workouts.map(workout => <div role="listitem" key={workout.id}><WorkoutCard workout={workout} detail={details[workout.id]} to={`/my-workouts/${workout.id}`} /></div>)}
      </div>}
    </section>
  </section>
}

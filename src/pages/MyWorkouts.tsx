import { useEffect, useState } from 'react'
import SectionHeader from '../components/SectionHeader'
import WorkoutSummaryList from '../components/WorkoutSummaryList'
import { errorMessage } from '../services/api'
import { getSession } from '../services/session'
import { listMyWorkouts, WorkoutSummary } from '../services/workouts'

/** Área do aluno: treinos atribuídos pelo personal (STEP-16). */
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

  return <section className="home-page">
    <header className="home-greeting">
      <h1>Olá, {firstName} <span aria-hidden="true">💪</span></h1>
      <p>Estes são os treinos que seu personal preparou para você.</p>
    </header>
    <SectionHeader title="Meus treinos" />
    {loading && <div className="state-message"><p>Carregando treinos...</p></div>}
    {!loading && error && <div className="state-message error-state" role="alert"><p>{error}</p></div>}
    {!loading && !error && workouts.length === 0 && <div className="state-message"><h2>Nenhum treino por enquanto</h2><p>Quando seu personal atribuir um treino, ele aparece aqui.</p></div>}
    {!loading && !error && workouts.length > 0 && <WorkoutSummaryList workouts={workouts} linkTo={w => `/my-workouts/${w.id}`} />}
  </section>
}

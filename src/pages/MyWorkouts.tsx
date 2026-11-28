import { ArrowRight, Barbell, Bell, CheckCircle, ListChecks } from '@phosphor-icons/react'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import MorphLink from '../components/MorphLink'
import { usePendingLinkRequests } from '../components/navBadges'
import SectionHeader from '../components/SectionHeader'
import StateMessage from '../components/StateMessage'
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
  const [reloadKey, setReloadKey] = useState(0)
  const firstName = getSession()?.user.name.split(' ')[0] ?? ''
  const pendingRequests = usePendingLinkRequests()

  useEffect(() => {
    let active = true
    setLoading(true)
    setError('')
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
  }, [reloadKey])

  const next = workouts.length > 0 ? nextWorkout(workouts) : undefined
  const nextDetail = next ? details[next.id] : undefined
  const doneCount = workouts.filter(w => w.completionCount > 0).length

  return <section className="home-page">
    <header className="student-hero">
      <div>
        <p className="hero-eyebrow">Bora treinar</p>
        <h1>Olá, {firstName}</h1>
      </div>
      {!loading && !error && workouts.length > 0 && <div className="progress-dots" aria-label={`Treinos concluídos: ${doneCount} de ${workouts.length}`} role="img">
        {workouts.map(w => <span key={w.id} className={w.completionCount > 0 ? 'done' : ''} />)}
        <small aria-hidden="true">{doneCount}/{workouts.length}</small>
      </div>}
    </header>

    {pendingRequests > 0 && <Link className="notice-card" to="/my-profile">
      <Bell size={22} weight="duotone" aria-hidden="true" />
      <span><strong>{pendingRequests === 1 ? 'Um personal quer acompanhar você' : `${pendingRequests} personais querem acompanhar você`}</strong><small>Veja e responda o convite no seu Perfil.</small></span>
      <ArrowRight size={18} weight="bold" aria-hidden="true" />
    </Link>}

    {next && <MorphLink className="next-workout" to={`/my-workouts/${next.id}`} state={{ preview: next }}>
      <span className="next-workout-icon" aria-hidden="true">{next.completionCount > 0 ? <CheckCircle size={26} weight="fill" /> : <Barbell size={26} weight="duotone" />}</span>
      <span className="next-workout-copy">
        <small>Próximo treino</small>
        <strong>{next.name}</strong>
        <span>{nextDetail ? `${plural(nextDetail.exercises.length, 'exercício')} · ${exercisePreview(nextDetail)}` : completionLabel(next.completionCount, next.lastCompletedAt)}</span>
      </span>
      <span className="next-workout-go">Começar <ArrowRight size={18} weight="bold" aria-hidden="true" /></span>
    </MorphLink>}

    <section className="home-section">
      <SectionHeader title="Meus treinos" />
      {loading && <StateMessage kind="loading" text="Carregando treinos..." rows={2} />}
      {!loading && error && <StateMessage kind="error" text={error} onRetry={() => setReloadKey(key => key + 1)} />}
      {!loading && !error && workouts.length === 0 && <StateMessage kind="empty" icon={<ListChecks size={26} weight="duotone" />} title="Nenhum treino por enquanto" text="Quando seu personal atribuir um treino, ele aparece aqui." action={<button className="button secondary" type="button" onClick={() => setReloadKey(key => key + 1)}>Atualizar</button>} />}
      {!loading && !error && workouts.length > 0 && <div className="workout-card-list stagger" role="list">
        {workouts.map(workout => <div role="listitem" key={workout.id}><WorkoutCard workout={workout} detail={details[workout.id]} to={`/my-workouts/${workout.id}`} /></div>)}
      </div>}
    </section>
  </section>
}

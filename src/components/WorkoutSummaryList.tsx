import { ArrowRight, Barbell, CheckCircle } from '@phosphor-icons/react'
import { Link } from 'react-router-dom'
import { WorkoutSummary } from '../services/workouts'
import { completionLabel } from '../utils/format'

type Props = {
  workouts: WorkoutSummary[]
  linkTo: (workout: WorkoutSummary) => string
  /** Estado repassado ao detalhe (ex.: origem para o botão Voltar). */
  linkState?: unknown
  showStudent?: boolean
}

/** Lista de treinos com o acompanhamento básico (quantas vezes e quando foi a última conclusão). */
export default function WorkoutSummaryList({ workouts, linkTo, linkState, showStudent = false }: Props) {
  return <div className="home-student-list" role="list">
    {workouts.map(workout => <Link className="home-student-row" to={linkTo(workout)} state={linkState} key={workout.id} role="listitem">
      <span className={`workout-badge${workout.completionCount > 0 ? ' done' : ''}`} aria-hidden="true">
        {workout.completionCount > 0 ? <CheckCircle size={20} weight="duotone" /> : <Barbell size={20} weight="duotone" />}
      </span>
      <span className="student-copy">
        <strong>{workout.name}</strong>
        <small>{showStudent ? `${workout.studentName} · ` : ''}{completionLabel(workout.completionCount, workout.lastCompletedAt)}</small>
      </span>
      <ArrowRight size={18} aria-hidden="true" />
    </Link>)}
  </div>
}

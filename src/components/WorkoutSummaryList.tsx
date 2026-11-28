import { ArrowRight, Barbell, CheckCircle } from '@phosphor-icons/react'
import { Link } from 'react-router-dom'
import { WorkoutSummary } from '../services/workouts'
import { completionLabel, formatDate } from '../utils/format'

type Props = {
  workouts: WorkoutSummary[]
  linkTo: (workout: WorkoutSummary) => string
  /** Estado repassado ao detalhe (ex.: origem para o botão Voltar). */
  linkState?: unknown
  showStudent?: boolean
  /** Acompanhamento do personal: chip de estado + datas de atribuição e última conclusão. */
  showStatus?: boolean
}

function statusLine(workout: WorkoutSummary) {
  const assigned = `Atribuído em ${formatDate(workout.createdAt)}`
  return workout.lastCompletedAt ? `${assigned} · última conclusão ${formatDate(workout.lastCompletedAt)}` : assigned
}

/** Lista de treinos com o acompanhamento básico (quantas vezes e quando foi a última conclusão). */
export default function WorkoutSummaryList({ workouts, linkTo, linkState, showStudent = false, showStatus = false }: Props) {
  return <div className="home-student-list" role="list">
    {workouts.map(workout => {
      const done = workout.completionCount > 0
      return <Link className={`home-student-row${showStatus ? ' with-status' : ''}`} to={linkTo(workout)} state={linkState} key={workout.id} role="listitem">
        <span className={`workout-badge${done ? ' done' : ''}`} aria-hidden="true">
          {done ? <CheckCircle size={20} weight="duotone" /> : <Barbell size={20} weight="duotone" />}
        </span>
        <span className="student-copy">
          <strong>{workout.name}</strong>
          <small>{showStudent ? `${workout.studentName} · ` : ''}{showStatus ? statusLine(workout) : completionLabel(workout.completionCount, workout.lastCompletedAt)}</small>
        </span>
        {showStatus && <span className={`chip${done ? ' chip-done' : ''}`}>{done ? `${workout.completionCount}x` : 'Pendente'}</span>}
        <ArrowRight size={18} aria-hidden="true" />
      </Link>
    })}
  </div>
}

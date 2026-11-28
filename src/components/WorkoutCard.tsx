import { Barbell, CaretRight, CheckCircle } from '@phosphor-icons/react'
import { Link } from 'react-router-dom'
import { WorkoutDetail, WorkoutSummary } from '../services/workouts'
import { formatDate, plural } from '../utils/format'

type Props = {
  workout: WorkoutSummary
  /** Detalhe do treino (exercícios); null = indisponível, undefined = carregando. */
  detail?: WorkoutDetail | null
  to: string
}

/** Prévia dos exercícios: "Agachamento · Remada · +2". */
export function exercisePreview(detail: WorkoutDetail, max = 2) {
  const names = detail.exercises.slice(0, max).map(item => item.name)
  const extra = detail.exercises.length - names.length
  return names.join(' · ') + (extra > 0 ? ` · +${extra}` : '')
}

/** Card de treino do aluno: nome, quantidade de exercícios e estado de conclusão (dados reais da API). */
export default function WorkoutCard({ workout, detail, to }: Props) {
  const done = workout.completionCount > 0
  return <Link className="workout-card" to={to}>
    <span className={`workout-badge${done ? ' done' : ''}`} aria-hidden="true">
      {done ? <CheckCircle size={22} weight="duotone" /> : <Barbell size={22} weight="duotone" />}
    </span>
    <span className="workout-card-body">
      <strong>{workout.name}</strong>
      <span className="workout-card-meta">
        {detail !== null && <span>{detail ? plural(detail.exercises.length, 'exercício') : 'Carregando…'}</span>}
        <span className={`chip${done ? ' chip-done' : ''}`}>{done ? `Concluído ${workout.completionCount}x` : 'Pendente'}</span>
      </span>
      {detail && detail.exercises.length > 0 && <small className="workout-card-preview">{exercisePreview(detail)}</small>}
      {done && workout.lastCompletedAt && <small className="workout-card-last">Último em {formatDate(workout.lastCompletedAt)}</small>}
    </span>
    <span className="workout-card-go">Ver<CaretRight size={16} weight="bold" aria-hidden="true" /></span>
  </Link>
}

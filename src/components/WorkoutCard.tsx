import { Barbell, CaretRight, ChalkboardTeacher, CheckCircle, UserCircle } from '@phosphor-icons/react'
import { WorkoutDetail, WorkoutSummary } from '../services/workouts'
import { formatDate, plural } from '../utils/format'
import MorphLink from './MorphLink'
import SwapIcon from './SwapIcon'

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

/**
 * v0.1.2 — origem discreta: "Meu treino" (criado pelo aluno) ou "Prescrito por …" (personal).
 * Respostas antigas sem origem não mostram nada.
 */
export function OriginBadge({ origin, authorName, linkActive }: { origin?: WorkoutSummary['origin']; authorName?: string | null; linkActive?: boolean }) {
  if (!origin) return null
  if (origin === 'INDEPENDENT') return <span className="origin-badge independent"><UserCircle size={13} weight="bold" aria-hidden="true" />Meu treino</span>
  return <span className="origin-badge prescribed"><ChalkboardTeacher size={13} weight="bold" aria-hidden="true" />
    {authorName ? `Prescrito por ${authorName}` : 'Prescrito'}{linkActive === false ? ' · vínculo encerrado' : ''}
  </span>
}

/** Card de treino do aluno: nome, quantidade de exercícios e estado de conclusão (dados reais da API). */
export default function WorkoutCard({ workout, detail, to }: Props) {
  const done = workout.completionCount > 0
  return <MorphLink className={`workout-card${done ? ' is-done' : ''}`} to={to} state={{ preview: workout }}>
    <span className={`workout-badge${done ? ' done' : ''}`} aria-hidden="true">
      <SwapIcon active={done ? 'done' : 'pending'} icons={{ done: <CheckCircle size={22} weight="fill" />, pending: <Barbell size={22} weight="duotone" /> }} />
    </span>
    <span className="workout-card-body">
      <strong>{workout.name}</strong>
      <OriginBadge origin={workout.origin} authorName={workout.authorName} linkActive={workout.linkActive} />
      <span className="workout-card-meta">
        {detail !== null && <span>{detail ? plural(detail.exercises.length, 'exercício') : 'Carregando…'}</span>}
        {workout.inProgress
          ? <span className="chip chip-current">Em andamento {workout.inProgress.doneCount}/{workout.inProgress.total}</span>
          : <span className={`chip${done ? ' chip-done' : ' chip-pending'}`}>{done ? `Concluído ${workout.completionCount}x` : 'Pendente'}</span>}
      </span>
      {detail && detail.exercises.length > 0 && <small className="workout-card-preview">{exercisePreview(detail)}</small>}
      {done && workout.lastCompletedAt && <small className="workout-card-last">Último em {formatDate(workout.lastCompletedAt)}</small>}
    </span>
    <span className="workout-card-go">{workout.inProgress ? 'Continuar' : 'Ver'}<CaretRight size={16} weight="bold" aria-hidden="true" /></span>
  </MorphLink>
}

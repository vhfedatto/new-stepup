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

/**
 * Card de treino do aluno: nome, origem, quantidade de exercícios e estado de conclusão (dados reais da API).
 * v1.2.x: layout em três faixas (topo: ícone + nome + estado; meio: exercícios; rodapé: última vez + ação). O
 * rodapé fica sempre no pé do card e os cards da mesma linha têm a mesma altura: nome longo quebra em até duas
 * linhas e a origem em uma, sem empurrar a ação.
 */
export default function WorkoutCard({ workout, detail, to }: Props) {
  const done = workout.completionCount > 0
  const status = workout.inProgress
    ? <span className="chip chip-current">Em andamento {workout.inProgress.doneCount}/{workout.inProgress.total}</span>
    : <span className={`chip${done ? ' chip-done' : ' chip-pending'}`}>{done ? `Concluído ${workout.completionCount}x` : 'Pendente'}</span>
  return <MorphLink className={`workout-card${done ? ' is-done' : ''}${workout.inProgress ? ' is-running' : ''}`} to={to} state={{ preview: workout }}>
    <span className="workout-card-top">
      <span className={`workout-badge${done ? ' done' : ''}`} aria-hidden="true">
        <SwapIcon active={done ? 'done' : 'pending'} icons={{ done: <CheckCircle size={22} weight="fill" />, pending: <Barbell size={22} weight="duotone" /> }} />
      </span>
      <span className="workout-card-title">
        <strong>{workout.name}</strong>
        <OriginBadge origin={workout.origin} authorName={workout.authorName} linkActive={workout.linkActive} />
      </span>
      <span className="workout-card-status">{status}</span>
    </span>
    {detail !== null && <span className="workout-card-body">
      <span className="workout-card-meta">{detail ? plural(detail.exercises.length, 'exercício') : 'Carregando…'}</span>
      {detail && detail.exercises.length > 0 && <small className="workout-card-preview">{exercisePreview(detail)}</small>}
    </span>}
    <span className="workout-card-foot">
      <small className="workout-card-last">{done && workout.lastCompletedAt ? `Último em ${formatDate(workout.lastCompletedAt)}` : workout.inProgress ? 'Sessão aberta' : 'Ainda não feito'}</small>
      <span className="workout-card-go">{workout.inProgress ? 'Continuar' : 'Ver'}<CaretRight size={16} weight="bold" aria-hidden="true" /></span>
    </span>
  </MorphLink>
}

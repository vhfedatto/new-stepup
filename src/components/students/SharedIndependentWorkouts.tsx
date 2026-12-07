import { CaretDown, LockSimple, UserCircle } from '@phosphor-icons/react'
import { useEffect, useState } from 'react'
import { errorMessage } from '../../services/api'
import { getSharedIndependentWorkout, listSharedIndependentWorkouts, WorkoutDetail, WorkoutSummary } from '../../services/workouts'
import { formatDate } from '../../utils/format'
import SectionHeader from '../SectionHeader'
import StateMessage from '../StateMessage'
import WorkoutExerciseList from '../WorkoutExerciseList'

/**
 * v0.1.2 — personal: treinos criados pelo próprio aluno, só se ele liberou ("Ver meus treinos próprios").
 * Somente leitura: o personal nunca edita nem executa um treino independente.
 */
export default function SharedIndependentWorkouts({ linkId }: { linkId: string }) {
  const [data, setData] = useState<{ shared: boolean; workouts: WorkoutSummary[] } | null>(null)
  const [error, setError] = useState('')
  const [open, setOpen] = useState<number | null>(null)
  const [details, setDetails] = useState<Record<number, WorkoutDetail | 'error'>>({})

  useEffect(() => {
    let active = true
    listSharedIndependentWorkouts(linkId)
      .then(result => { if (active) setData(result) })
      .catch(err => { if (active) setError(errorMessage(err, 'Não foi possível carregar os treinos próprios do aluno.')) })
    return () => { active = false }
  }, [linkId])

  function toggle(id: number) {
    setOpen(current => current === id ? null : id)
    if (details[id]) return
    getSharedIndependentWorkout(linkId, id)
      .then(detail => setDetails(current => ({ ...current, [id]: detail })))
      .catch(() => setDetails(current => ({ ...current, [id]: 'error' })))
  }

  return <section className="shared-independent">
    <SectionHeader title="Treinos criados pelo aluno" />
    {error && <StateMessage kind="error" text={error} />}
    {!error && !data && <StateMessage kind="loading" rows={1} />}
    {data && !data.shared && <div className="side-empty"><LockSimple size={22} weight="duotone" aria-hidden="true" /><p>O aluno não compartilhou os treinos que ele mesmo criou.</p></div>}
    {data?.shared && data.workouts.length === 0 && <p className="field-hint">O aluno não tem treinos próprios ativos.</p>}
    {data?.shared && data.workouts.length > 0 && <ul className="shared-workouts">
      {data.workouts.map(workout => {
        const detail = details[workout.id]
        return <li key={workout.id}>
          <button type="button" className="shared-workout-head" aria-expanded={open === workout.id} onClick={() => toggle(workout.id)}>
            <UserCircle size={18} weight="duotone" aria-hidden="true" />
            <span><strong>{workout.name}</strong><small>Criado pelo aluno · {workout.completionCount > 0 ? `concluído ${workout.completionCount}x, último em ${formatDate(workout.lastCompletedAt!)}` : 'ainda não concluído'}</small></span>
            <CaretDown size={16} weight="bold" aria-hidden="true" />
          </button>
          {open === workout.id && (detail === 'error'
            ? <p className="form-error">Não foi possível carregar os exercícios.</p>
            : detail ? <WorkoutExerciseList items={detail.exercises} /> : <StateMessage kind="loading" rows={1} />)}
        </li>
      })}
    </ul>}
  </section>
}

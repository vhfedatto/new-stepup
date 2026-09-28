import { WorkoutItem } from '../services/workouts'
import { formatRest } from '../utils/format'

/** Exercícios do treino na ordem de execução. */
export default function WorkoutExerciseList({ items }: { items: WorkoutItem[] }) {
  return <ol className="exercise-steps">
    {items.map(item => <li className="exercise-step" key={item.position}>
      <span className="position-badge">{item.position}</span>
      <div className="student-copy">
        <strong>{item.name}</strong>
        <small>{item.muscleGroup ?? 'Sem grupo muscular'}</small>
      </div>
      <div className="exercise-step-dose">
        <strong>{item.sets} × {item.repetitions}</strong>
        <small>{formatRest(item.restSeconds)}</small>
      </div>
    </li>)}
  </ol>
}

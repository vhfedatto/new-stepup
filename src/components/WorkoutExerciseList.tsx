import { WorkoutItem } from '../services/workouts'
import { formatRestShort } from '../utils/format'

/** Exercícios do treino na ordem de execução, em cards escaneáveis (séries, repetições e descanso). */
export default function WorkoutExerciseList({ items }: { items: WorkoutItem[] }) {
  return <ol className="exercise-cards">
    {items.map(item => <li className="exercise-card" key={item.position}>
      <span className="exercise-card-order" aria-hidden="true">{item.position}</span>
      <div className="exercise-card-body">
        <strong className="exercise-card-name">{item.name}</strong>
        <small className="exercise-card-group">{item.muscleGroup ?? 'Sem grupo muscular'}</small>
        <dl className="exercise-dose">
          <div><dt>Séries</dt><dd>{item.sets}</dd></div>
          <div><dt>Repetições</dt><dd>{item.repetitions}</dd></div>
          <div><dt>Descanso</dt><dd>{formatRestShort(item.restSeconds)}</dd></div>
        </dl>
      </div>
    </li>)}
  </ol>
}

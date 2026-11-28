import { Timer } from '@phosphor-icons/react'
import { CSSProperties } from 'react'
import { WorkoutItem } from '../services/workouts'
import { formatRestShort } from '../utils/format'
import { categoryOf } from '../utils/visual'

/**
 * Sequência do treino como trilha: a ordem fica no trilho à esquerda (número + linha de progressão)
 * e cada passo mostra o que fazer em leitura imediata: séries × repetições e descanso.
 */
export default function WorkoutExerciseList({ items }: { items: WorkoutItem[] }) {
  return <ol className="exercise-flow">
    {items.map((item, index) => {
      const category = categoryOf(item.muscleGroup)
      return <li className="exercise-flow-item" key={item.position} style={{ '--i': index } as CSSProperties}>
        <span className="exercise-flow-order" aria-hidden="true">{item.position}</span>
        <div className="exercise-flow-card">
          <span className={`category-tile tone-${category.tone}`} aria-hidden="true">{category.icon(20)}</span>
          <div className="exercise-flow-main">
            <strong className="exercise-flow-name">{item.name}</strong>
            <small>{item.muscleGroup ?? 'Sem grupo muscular'}</small>
          </div>
          <div className="exercise-flow-dose">
            <span className="visually-hidden">{item.sets} séries de {item.repetitions} repetições, descanso {formatRestShort(item.restSeconds)}</span>
            <span className="dose-main" aria-hidden="true"><b>{item.sets}</b><i>×</i><b>{item.repetitions}</b></span>
            <span className="dose-labels" aria-hidden="true">séries × reps</span>
            <span className="dose-rest" aria-hidden="true"><Timer size={13} weight="bold" />{formatRestShort(item.restSeconds)}</span>
          </div>
        </div>
      </li>
    })}
  </ol>
}

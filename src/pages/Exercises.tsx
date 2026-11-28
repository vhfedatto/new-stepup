import { Barbell, DotsThree, PencilSimple, Plus, Trash } from '@phosphor-icons/react'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import FeedbackBanner, { useRouteFeedback } from '../components/FeedbackBanner'
import PageHeader from '../components/PageHeader'
import { errorMessage } from '../services/api'
import { deleteExercise, Exercise, listExercises } from '../services/exercises'

/** Biblioteca de exercícios do personal (STEP-11). */
export default function Exercises() {
  const [exercises, setExercises] = useState<Exercise[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [feedback, setFeedback] = useRouteFeedback()
  const [deletingId, setDeletingId] = useState<number | null>(null)

  useEffect(() => {
    let active = true
    listExercises()
      .then(items => { if (active) setExercises(items) })
      .catch(err => { if (active) setError(errorMessage(err, 'Não foi possível carregar os exercícios. Tente novamente.')) })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [])

  async function handleDelete(exercise: Exercise) {
    if (deletingId !== null) return
    if (!window.confirm(`Excluir o exercício ${exercise.name}? Ele sai da biblioteca, mas continua nos treinos que já o usam.`)) return
    setFeedback(null)
    setDeletingId(exercise.id)
    try {
      await deleteExercise(exercise.id)
      setExercises(current => current.filter(item => item.id !== exercise.id))
      setFeedback({ text: 'Exercício excluído com sucesso.' })
    } catch (err) {
      setFeedback({ text: errorMessage(err, 'Não foi possível excluir o exercício. Tente novamente.'), tone: 'error' })
    } finally {
      setDeletingId(null)
    }
  }

  return <section className="students-page">
    <PageHeader title="Exercícios" action={<Link className="button add-student-button" to="/exercises/new" aria-label="Adicionar exercício"><Plus size={20} weight="bold" /><span>Adicionar exercício</span></Link>} />
    <FeedbackBanner feedback={feedback} onDismiss={() => setFeedback(null)} />
    {loading && <div className="state-message"><p>Carregando exercícios...</p></div>}
    {!loading && error && <div className="state-message error-state" role="alert"><p>{error}</p></div>}
    {!loading && !error && exercises.length === 0 && <div className="state-message"><h2>Nenhum exercício cadastrado</h2><p>Os exercícios da biblioteca são usados para montar os treinos.</p><Link className="button" to="/exercises/new"><Plus size={19} weight="bold" />Adicionar exercício</Link></div>}
    {!loading && !error && exercises.length > 0 && <div className="student-list" role="list">
      {exercises.map(exercise => <article className="student-row" key={exercise.id} role="listitem">
        <div className="student-summary">
          <span className="workout-badge" aria-hidden="true"><Barbell size={20} weight="duotone" /></span>
          <div className="student-copy"><h2>{exercise.name}</h2><p>{[exercise.muscleGroup, exercise.description].filter(Boolean).join(' · ') || 'Sem grupo muscular'}</p></div>
        </div>
        <details className="student-menu">
          <summary aria-label={`Ações para ${exercise.name}`}><DotsThree size={24} weight="bold" /></summary>
          <div className="student-menu-popover">
            <Link to={`/exercises/${exercise.id}/edit`}><PencilSimple size={17} />Editar</Link>
            <button type="button" onClick={() => handleDelete(exercise)} disabled={deletingId !== null}><Trash size={17} />{deletingId === exercise.id ? 'Excluindo...' : 'Excluir'}</button>
          </div>
        </details>
      </article>)}
    </div>}
  </section>
}

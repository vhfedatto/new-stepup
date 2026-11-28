import { Barbell, DotsThree, PencilSimple, Plus, Trash } from '@phosphor-icons/react'
import { CSSProperties, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useConfirm } from '../components/ConfirmDialog'
import FeedbackBanner, { useRouteFeedback } from '../components/FeedbackBanner'
import { closeMenuOf } from '../components/menu'
import PageHeader from '../components/PageHeader'
import SearchField, { matches } from '../components/SearchField'
import StateMessage from '../components/StateMessage'
import { errorMessage } from '../services/api'
import { deleteExercise, Exercise, listExercises } from '../services/exercises'
import { categoryOf } from '../utils/visual'

/** Biblioteca de exercícios do personal (STEP-11). */
export default function Exercises() {
  const [exercises, setExercises] = useState<Exercise[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [reloadKey, setReloadKey] = useState(0)
  const [query, setQuery] = useState('')
  const [group, setGroup] = useState('')
  const [feedback, setFeedback] = useRouteFeedback()
  const [deletingId, setDeletingId] = useState<number | null>(null)
  const [confirm, confirmDialog] = useConfirm()

  useEffect(() => {
    let active = true
    setLoading(true)
    setError('')
    listExercises()
      .then(items => { if (active) setExercises(items) })
      .catch(err => { if (active) setError(errorMessage(err, 'Não foi possível carregar os exercícios.')) })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [reloadKey])

  async function handleDelete(exercise: Exercise) {
    if (deletingId !== null) return
    const confirmed = await confirm({
      title: `Excluir ${exercise.name}?`,
      message: 'Ele sai da biblioteca, mas continua nos treinos que já o usam.',
      confirmLabel: 'Excluir exercício',
      tone: 'danger',
    })
    if (!confirmed) return
    setFeedback(null)
    setDeletingId(exercise.id)
    try {
      await deleteExercise(exercise.id)
      setExercises(current => current.filter(item => item.id !== exercise.id))
      setFeedback({ text: 'Exercício excluído.' })
    } catch (err) {
      setFeedback({ text: errorMessage(err, 'Não foi possível excluir o exercício. Tente novamente.'), tone: 'error' })
    } finally {
      setDeletingId(null)
    }
  }

  // Grupos musculares reais da biblioteca (texto livre do personal), do mais usado ao menos usado.
  const groupCounts = new Map<string, { label: string; count: number }>()
  for (const exercise of exercises) {
    const label = exercise.muscleGroup?.trim()
    if (!label) continue
    const key = label.toLowerCase()
    groupCounts.set(key, { label: groupCounts.get(key)?.label ?? label, count: (groupCounts.get(key)?.count ?? 0) + 1 })
  }
  const groups = [...groupCounts.entries()].sort((a, b) => b[1].count - a[1].count)
  const visible = exercises.filter(exercise =>
    matches(query, exercise.name, exercise.muscleGroup, exercise.description)
    && (!group || exercise.muscleGroup?.trim().toLowerCase() === group))

  return <section className="students-page">
    <PageHeader title="Exercícios" action={<Link className="button add-student-button" to="/exercises/new" aria-label="Adicionar exercício"><Plus size={20} weight="bold" /><span>Adicionar exercício</span></Link>} />
    <FeedbackBanner feedback={feedback} onDismiss={() => setFeedback(null)} />
    {loading && <StateMessage kind="loading" text="Carregando exercícios..." />}
    {!loading && error && <StateMessage kind="error" text={error} onRetry={() => setReloadKey(key => key + 1)} />}
    {!loading && !error && exercises.length === 0 && <StateMessage kind="empty" icon={<Barbell size={26} weight="duotone" />} title="Nenhum exercício cadastrado" text="Os exercícios da biblioteca são usados para montar os treinos." action={<Link className="button" to="/exercises/new"><Plus size={19} weight="bold" />Adicionar exercício</Link>} />}
    {!loading && !error && exercises.length > 0 && <>
      {exercises.length > 3 && <SearchField value={query} onChange={setQuery} label="Buscar exercício" placeholder="Buscar por nome ou grupo muscular" />}
      {groups.length > 1 && <div className="filter-chips" role="group" aria-label="Filtrar por grupo muscular">
        <button type="button" className={`filter-chip${group === '' ? ' active' : ''}`} aria-pressed={group === ''} onClick={() => setGroup('')}>Todos<span>{exercises.length}</span></button>
        {groups.map(([key, info]) => {
          const category = categoryOf(info.label)
          return <button key={key} type="button" className={`filter-chip tone-${category.tone}${group === key ? ' active' : ''}`} aria-pressed={group === key} onClick={() => setGroup(current => current === key ? '' : key)}>
            {category.icon(15)}{info.label}<span>{info.count}</span>
          </button>
        })}
      </div>}
      {visible.length === 0
        ? <div className="side-empty"><Barbell size={22} weight="duotone" aria-hidden="true" /><p>Nenhum exercício encontrado{query ? ` para “${query}”` : ' neste grupo'}.</p></div>
        : <div className="exercise-grid stagger" role="list">
            {visible.map((exercise, index) => {
              const category = categoryOf(exercise.muscleGroup)
              return <article className={`student-row exercise-row${deletingId === exercise.id ? ' is-busy' : ''}`} key={exercise.id} role="listitem" aria-busy={deletingId === exercise.id} style={{ '--i': index } as CSSProperties}>
              <div className="student-summary">
                <span className={`category-tile tone-${category.tone}`} aria-hidden="true">{category.icon(22)}</span>
                <div className="student-copy">
                  <h2>{exercise.name}</h2>
                  <p>{exercise.muscleGroup && <span className={`group-label tone-${category.tone}`}>{exercise.muscleGroup}</span>}{exercise.description && <span className="exercise-description">{exercise.description}</span>}</p>
                </div>
              </div>
              <details className="student-menu">
                <summary aria-label={`Ações para ${exercise.name}`}><DotsThree size={24} weight="bold" /></summary>
                <div className="student-menu-popover">
                  <Link to={`/exercises/${exercise.id}/edit`}><PencilSimple size={17} />Editar</Link>
                  <button type="button" onClick={event => { closeMenuOf(event.currentTarget); handleDelete(exercise) }} disabled={deletingId !== null}><Trash size={17} />{deletingId === exercise.id ? 'Excluindo...' : 'Excluir'}</button>
                </div>
              </details>
            </article>
            })}
          </div>}
    </>}
    {confirmDialog}
  </section>
}

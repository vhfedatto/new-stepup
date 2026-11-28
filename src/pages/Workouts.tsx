import { Archive, ClipboardText, Plus } from '@phosphor-icons/react'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import FeedbackBanner, { useRouteFeedback } from '../components/FeedbackBanner'
import PageHeader from '../components/PageHeader'
import Segmented from '../components/Segmented'
import StateMessage from '../components/StateMessage'
import WorkoutSummaryList from '../components/WorkoutSummaryList'
import { errorMessage } from '../services/api'
import { listWorkouts, WorkoutSummary } from '../services/workouts'

type Filter = 'all' | 'pending' | 'done' | 'archived'

const FILTERS: { value: Filter; label: string; test: (w: WorkoutSummary) => boolean }[] = [
  { value: 'all', label: 'Todos', test: () => true },
  { value: 'pending', label: 'Pendentes', test: w => w.completionCount === 0 },
  { value: 'done', label: 'Concluídos', test: w => w.completionCount > 0 },
]

const fromHere = { from: '/workouts', fromLabel: 'Treinos' }

/**
 * Treinos do personal com o acompanhamento das conclusões: ativos (GET /workouts) e, na aba
 * "Arquivados", os que o aluno não vê mais (GET /workouts?status=archived).
 */
export default function Workouts() {
  const [workouts, setWorkouts] = useState<WorkoutSummary[]>([])
  const [archived, setArchived] = useState<WorkoutSummary[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [filter, setFilter] = useState<Filter>('all')
  const [feedback, setFeedback] = useRouteFeedback()
  const [reloadKey, setReloadKey] = useState(0)

  useEffect(() => {
    let active = true
    setLoading(true)
    setError('')
    // Mais recentes primeiro: quem acabou de ser atribuído aparece no topo.
    const newestFirst = (items: WorkoutSummary[]) => [...items].sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    Promise.all([listWorkouts('active'), listWorkouts('archived')])
      .then(([activeItems, archivedItems]) => {
        if (!active) return
        setWorkouts(newestFirst(activeItems))
        setArchived(newestFirst(archivedItems))
      })
      .catch(err => { if (active) setError(errorMessage(err, 'Não foi possível carregar os treinos. Tente novamente.')) })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [reloadKey])

  const current = FILTERS.find(f => f.value === filter)
  const visible = filter === 'archived' ? archived : workouts.filter(current!.test)
  const options = [
    ...FILTERS.map(f => ({ value: f.value, label: f.label, count: workouts.filter(f.test).length })),
    { value: 'archived' as Filter, label: 'Arquivados', count: archived.length },
  ]
  const emptyText: Record<Filter, string> = {
    all: 'Nenhum treino ativo. Os arquivados estão na última aba.',
    pending: 'Nenhum pendente: todos já foram concluídos ao menos uma vez.',
    done: 'Nenhum treino concluído ainda.',
    archived: 'Nenhum treino arquivado. Arquive pelo detalhe do treino para tirá-lo do aluno sem perder o histórico.',
  }

  return <section className="students-page">
    <PageHeader title="Treinos" action={<Link className="button add-student-button" to="/workouts/new" state={fromHere} aria-label="Criar treino"><Plus size={20} weight="bold" /><span>Criar treino</span></Link>} />
    <FeedbackBanner feedback={feedback} onDismiss={() => setFeedback(null)} />
    {loading && <StateMessage kind="loading" text="Carregando treinos..." />}
    {!loading && error && <StateMessage kind="error" text={error} onRetry={() => setReloadKey(key => key + 1)} />}
    {!loading && !error && workouts.length === 0 && archived.length === 0 && <StateMessage kind="empty" icon={<ClipboardText size={26} weight="duotone" />} title="Nenhum treino criado" text="Escolha um aluno, monte a sequência de exercícios e atribua." action={<Link className="button" to="/workouts/new" state={fromHere}><Plus size={19} weight="bold" />Criar treino</Link>} />}
    {!loading && !error && (workouts.length > 0 || archived.length > 0) && <>
      <Segmented label="Filtrar treinos" value={filter} onChange={setFilter} options={options} />
      {visible.length === 0
        ? <div className="side-empty">{filter === 'archived' ? <Archive size={22} weight="duotone" aria-hidden="true" /> : <ClipboardText size={22} weight="duotone" aria-hidden="true" />}<p>{emptyText[filter]}</p></div>
        : <WorkoutSummaryList workouts={visible} linkTo={w => `/workouts/${w.id}`} linkState={fromHere} showStudent showStatus />}
    </>}
  </section>
}

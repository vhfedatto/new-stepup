import { ClipboardText, Plus } from '@phosphor-icons/react'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import FeedbackBanner, { useRouteFeedback } from '../components/FeedbackBanner'
import PageHeader from '../components/PageHeader'
import StateMessage from '../components/StateMessage'
import WorkoutSummaryList from '../components/WorkoutSummaryList'
import { errorMessage } from '../services/api'
import { listWorkouts, WorkoutSummary } from '../services/workouts'

type Filter = 'all' | 'pending' | 'done'

const FILTERS: { value: Filter; label: string; test: (w: WorkoutSummary) => boolean }[] = [
  { value: 'all', label: 'Todos', test: () => true },
  { value: 'pending', label: 'Pendentes', test: w => w.completionCount === 0 },
  { value: 'done', label: 'Concluídos', test: w => w.completionCount > 0 },
]

const fromHere = { from: '/workouts', fromLabel: 'Treinos' }

/** Todos os treinos ativos do personal (GET /workouts), com o acompanhamento das conclusões. */
export default function Workouts() {
  const [workouts, setWorkouts] = useState<WorkoutSummary[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [filter, setFilter] = useState<Filter>('all')
  const [feedback, setFeedback] = useRouteFeedback()
  const [reloadKey, setReloadKey] = useState(0)

  useEffect(() => {
    let active = true
    setLoading(true)
    setError('')
    listWorkouts()
      // Mais recentes primeiro: quem acabou de ser atribuído aparece no topo.
      .then(items => { if (active) setWorkouts([...items].sort((a, b) => b.createdAt.localeCompare(a.createdAt))) })
      .catch(err => { if (active) setError(errorMessage(err, 'Não foi possível carregar os treinos. Tente novamente.')) })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [reloadKey])

  const current = FILTERS.find(f => f.value === filter)!
  const visible = workouts.filter(current.test)

  return <section className="students-page">
    <PageHeader title="Treinos" action={<Link className="button add-student-button" to="/workouts/new" state={fromHere} aria-label="Criar treino"><Plus size={20} weight="bold" /><span>Criar treino</span></Link>} />
    <FeedbackBanner feedback={feedback} onDismiss={() => setFeedback(null)} />
    {loading && <StateMessage kind="loading" text="Carregando treinos..." />}
    {!loading && error && <StateMessage kind="error" text={error} onRetry={() => setReloadKey(key => key + 1)} />}
    {!loading && !error && workouts.length === 0 && <StateMessage kind="empty" icon={<ClipboardText size={26} weight="duotone" />} title="Nenhum treino criado" text="Escolha um aluno, monte a sequência de exercícios e atribua." action={<Link className="button" to="/workouts/new" state={fromHere}><Plus size={19} weight="bold" />Criar treino</Link>} />}
    {!loading && !error && workouts.length > 0 && <>
      <div className="filter-chips" role="group" aria-label="Filtrar treinos">
        {FILTERS.map(f => <button key={f.value} type="button" className={`filter-chip${filter === f.value ? ' active' : ''}`} aria-pressed={filter === f.value} onClick={() => setFilter(f.value)}>
          {f.label}<span>{workouts.filter(f.test).length}</span>
        </button>)}
      </div>
      {visible.length === 0
        ? <div className="home-student-list"><p className="inline-state">{filter === 'pending' ? 'Todos os treinos já foram concluídos ao menos uma vez.' : 'Nenhum treino concluído ainda.'}</p></div>
        : <WorkoutSummaryList workouts={visible} linkTo={w => `/workouts/${w.id}`} linkState={fromHere} showStudent showStatus />}
    </>}
  </section>
}

import { At, Plus, UsersThree } from '@phosphor-icons/react'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useConfirm } from '../components/ConfirmDialog'
import FeedbackBanner, { useRouteFeedback } from '../components/FeedbackBanner'
import PageHeader from '../components/PageHeader'
import SearchField, { matches } from '../components/SearchField'
import StateMessage from '../components/StateMessage'
import StudentList from '../components/StudentList'
import { errorMessage } from '../services/api'
import { deleteStudent, listStudents, Student } from '../services/students'
import { listWorkouts, RECENT_DAYS, statsByStudent, StudentWorkoutStats, withoutRecentCompletion } from '../services/workouts'

type ActivityFilter = 'all' | 'running' | 'quiet'

export default function Students() {
  const [students, setStudents] = useState<Student[]>([])
  const [stats, setStats] = useState<Map<number, StudentWorkoutStats> | undefined>()
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [reloadKey, setReloadKey] = useState(0)
  const [query, setQuery] = useState('')
  const [activity, setActivity] = useState<ActivityFilter>('all')
  const [feedback, setFeedback] = useRouteFeedback()
  const [deletingId, setDeletingId] = useState<number | null>(null)
  const [confirm, confirmDialog] = useConfirm()

  useEffect(() => {
    let active = true
    setLoading(true)
    setError('')
    // Os treinos só enriquecem a lista ("2 treinos" / "Sem treino"): se falharem, a lista de alunos continua.
    Promise.all([listStudents(), listWorkouts().catch(() => null)])
      .then(([items, workouts]) => {
        if (!active) return
        setStudents(items)
        if (workouts) setStats(statsByStudent(workouts))
      })
      .catch((err) => { if (active) setError(errorMessage(err, 'Não foi possível carregar os alunos.')) })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [reloadKey])

  async function handleDelete(student: Student) {
    if (deletingId !== null) return
    // Aluno vinculado por convite tem conta própria: só o vínculo com você termina.
    const linked = student.origin === 'LINKED'
    const confirmed = await confirm({
      title: linked ? `Desvincular ${student.name}?` : `Excluir ${student.name}?`,
      message: linked
        ? 'Você deixa de acompanhar este aluno e ele deixa de ver seus treinos. A conta dele continua ativa. Treinos e conclusões continuam no histórico.'
        : 'O aluno perde o acesso ao StepUp (se não estiver vinculado a outro personal). Treinos e conclusões continuam no histórico.',
      confirmLabel: linked ? 'Desvincular aluno' : 'Excluir aluno',
      tone: 'danger',
    })
    if (!confirmed) return
    setFeedback(null)
    setDeletingId(student.id)
    try {
      await deleteStudent(student.id)
      setStudents(current => current.filter(item => item.id !== student.id))
      setFeedback({ text: linked ? 'Aluno desvinculado.' : 'Aluno excluído.' })
    } catch (err) {
      setFeedback({ text: errorMessage(err, 'Não foi possível excluir o aluno. Tente novamente.'), tone: 'error' })
    } finally {
      setDeletingId(null)
    }
  }

  // Filtros de acompanhamento (v0.1.9): só alunos com treino ativo entram em "sem conclusão recente".
  const isRunning = (student: Student) => (stats?.get(student.id)?.inProgress ?? 0) > 0
  const isQuiet = (student: Student) => {
    const info = stats?.get(student.id)
    return Boolean(info) && !isRunning(student) && withoutRecentCompletion(info?.lastCompletedAt ?? null)
  }
  const byActivity = (student: Student) => activity === 'all' || (activity === 'running' ? isRunning(student) : isQuiet(student))
  const visible = students.filter(student => byActivity(student) && matches(query, student.name, student.email, student.username ?? ''))
  const filters: { value: ActivityFilter; label: string; count: number }[] = [
    { value: 'all', label: 'Todos', count: students.length },
    { value: 'running', label: 'Treino em andamento', count: students.filter(isRunning).length },
    { value: 'quiet', label: `Sem conclusão em ${RECENT_DAYS} dias`, count: students.filter(isQuiet).length },
  ]

  return <section className="students-page">
    <PageHeader title="Alunos" action={<div className="page-header-actions">
      <Link className="button secondary link-student-button" to="/students/link" aria-label="Vincular aluno existente"><At size={19} weight="bold" /><span>Vincular por @</span></Link>
      <Link className="button add-student-button" to="/students/new" aria-label="Adicionar aluno"><Plus size={20} weight="bold" /><span>Adicionar aluno</span></Link>
    </div>} />
    <FeedbackBanner feedback={feedback} onDismiss={() => setFeedback(null)} />
    {loading && <StateMessage kind="loading" text="Carregando alunos..." />}
    {!loading && error && <StateMessage kind="error" text={error} onRetry={() => setReloadKey(key => key + 1)} />}
    {!loading && !error && students.length === 0 && <StateMessage kind="empty" icon={<UsersThree size={26} weight="duotone" />} title="Nenhum aluno cadastrado" text="Cadastre um aluno ou vincule quem já tem conta no StepUp pelo @username." action={<div className="state-actions"><Link className="button" to="/students/new"><Plus size={19} weight="bold" />Adicionar aluno</Link><Link className="button secondary" to="/students/link"><At size={18} weight="bold" />Vincular por @</Link></div>} />}
    {!loading && !error && students.length > 0 && <>
      {students.length > 3 && <SearchField value={query} onChange={setQuery} label="Buscar aluno" placeholder="Buscar por nome, @ ou e-mail" />}
      {stats && <div className="filter-chips" role="group" aria-label="Filtrar por atividade">
        {filters.map(filter => <button key={filter.value} type="button" className={`filter-chip${activity === filter.value ? ' active' : ''}`} aria-pressed={activity === filter.value} onClick={() => setActivity(filter.value)}>
          {filter.label}<span>{filter.count}</span>
        </button>)}
      </div>}
      {visible.length === 0
        ? <div className="home-student-list"><p className="inline-state">{query ? `Nenhum aluno encontrado para “${query}”.` : activity === 'running' ? 'Nenhum aluno com treino em andamento agora.' : `Todos os alunos com treino ativo concluíram algum nos últimos ${RECENT_DAYS} dias.`}</p></div>
        : <StudentList students={visible} onDelete={handleDelete} deletingId={deletingId} stats={stats} />}
    </>}
    {confirmDialog}
  </section>
}

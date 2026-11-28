import { Plus, UsersThree } from '@phosphor-icons/react'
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
import { listWorkouts, statsByStudent, StudentWorkoutStats } from '../services/workouts'

export default function Students() {
  const [students, setStudents] = useState<Student[]>([])
  const [stats, setStats] = useState<Map<number, StudentWorkoutStats> | undefined>()
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [reloadKey, setReloadKey] = useState(0)
  const [query, setQuery] = useState('')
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
    const confirmed = await confirm({
      title: `Excluir ${student.name}?`,
      message: 'O aluno perde o acesso ao StepUp. Treinos e conclusões continuam no histórico.',
      confirmLabel: 'Excluir aluno',
      tone: 'danger',
    })
    if (!confirmed) return
    setFeedback(null)
    setDeletingId(student.id)
    try {
      await deleteStudent(student.id)
      setStudents(current => current.filter(item => item.id !== student.id))
      setFeedback({ text: 'Aluno excluído.' })
    } catch (err) {
      setFeedback({ text: errorMessage(err, 'Não foi possível excluir o aluno. Tente novamente.'), tone: 'error' })
    } finally {
      setDeletingId(null)
    }
  }

  const visible = students.filter(student => matches(query, student.name, student.email))

  return <section className="students-page">
    <PageHeader title="Alunos" action={<Link className="button add-student-button" to="/students/new" aria-label="Adicionar aluno"><Plus size={20} weight="bold" /><span>Adicionar aluno</span></Link>} />
    <FeedbackBanner feedback={feedback} onDismiss={() => setFeedback(null)} />
    {loading && <StateMessage kind="loading" text="Carregando alunos..." />}
    {!loading && error && <StateMessage kind="error" text={error} onRetry={() => setReloadKey(key => key + 1)} />}
    {!loading && !error && students.length === 0 && <StateMessage kind="empty" icon={<UsersThree size={26} weight="duotone" />} title="Nenhum aluno cadastrado" text="Cadastre um aluno para criar e atribuir treinos." action={<Link className="button" to="/students/new"><Plus size={19} weight="bold" />Adicionar aluno</Link>} />}
    {!loading && !error && students.length > 0 && <>
      {students.length > 3 && <SearchField value={query} onChange={setQuery} label="Buscar aluno" placeholder="Buscar por nome ou e-mail" />}
      {visible.length === 0
        ? <div className="home-student-list"><p className="inline-state">Nenhum aluno encontrado para “{query}”.</p></div>
        : <StudentList students={visible} onDelete={handleDelete} deletingId={deletingId} stats={stats} />}
    </>}
    {confirmDialog}
  </section>
}

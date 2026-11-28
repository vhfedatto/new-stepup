import { Plus } from '@phosphor-icons/react'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import FeedbackBanner, { useRouteFeedback } from '../components/FeedbackBanner'
import PageHeader from '../components/PageHeader'
import StudentList from '../components/StudentList'
import { errorMessage } from '../services/api'
import { deleteStudent, listStudents, Student } from '../services/students'
import { listWorkouts, statsByStudent, StudentWorkoutStats } from '../services/workouts'

export default function Students() {
  const [students, setStudents] = useState<Student[]>([])
  const [stats, setStats] = useState<Map<number, StudentWorkoutStats> | undefined>()
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [feedback, setFeedback] = useRouteFeedback()
  const [deletingId, setDeletingId] = useState<number | null>(null)

  useEffect(() => {
    let active = true
    // Os treinos só enriquecem a lista ("2 treinos" / "Sem treino"): se falharem, a lista de alunos continua.
    Promise.all([listStudents(), listWorkouts().catch(() => null)])
      .then(([items, workouts]) => {
        if (!active) return
        setStudents(items)
        if (workouts) setStats(statsByStudent(workouts))
      })
      .catch((err) => { if (active) setError(errorMessage(err, 'Não foi possível carregar os alunos. Tente novamente.')) })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [])

  async function handleDelete(student: Student) {
    if (deletingId !== null) return
    if (!window.confirm(`Excluir o aluno ${student.name}? Ele perde o acesso ao StepUp; treinos e conclusões ficam no histórico.`)) return
    setFeedback(null)
    setDeletingId(student.id)
    try {
      await deleteStudent(student.id)
      setStudents(current => current.filter(item => item.id !== student.id))
      setFeedback({ text: 'Aluno excluído com sucesso.' })
    } catch (err) {
      setFeedback({ text: errorMessage(err, 'Não foi possível excluir o aluno. Tente novamente.'), tone: 'error' })
    } finally {
      setDeletingId(null)
    }
  }

  return <section className="students-page">
    <PageHeader title="Alunos" action={<Link className="button add-student-button" to="/students/new" aria-label="Adicionar aluno"><Plus size={20} weight="bold" /><span>Adicionar aluno</span></Link>} />
    <FeedbackBanner feedback={feedback} onDismiss={() => setFeedback(null)} />
    {loading && <div className="state-message"><p>Carregando alunos...</p></div>}
    {!loading && error && <div className="state-message error-state" role="alert"><p>{error}</p></div>}
    {!loading && !error && students.length === 0 && <div className="state-message"><h2>Nenhum aluno cadastrado</h2><p>Cadastre um aluno para criar e atribuir treinos.</p><Link className="button" to="/students/new"><Plus size={19} weight="bold" />Adicionar aluno</Link></div>}
    {!loading && !error && students.length > 0 && <StudentList students={students} onDelete={handleDelete} deletingId={deletingId} stats={stats} />}
  </section>
}

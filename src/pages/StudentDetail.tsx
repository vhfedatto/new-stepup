import { PencilSimple, Plus } from '@phosphor-icons/react'
import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import PageHeader from '../components/PageHeader'
import SectionHeader from '../components/SectionHeader'
import StudentAvatar from '../components/StudentAvatar'
import WorkoutSummaryList from '../components/WorkoutSummaryList'
import { errorMessage } from '../services/api'
import { getStudentById, Student } from '../services/students'
import { listStudentWorkouts, WorkoutSummary } from '../services/workouts'
import { formatDateTime } from '../utils/format'

/** Perfil do aluno para o personal: treinos atribuídos e acompanhamento das conclusões (STEP-21). */
export default function StudentDetail() {
  const { id } = useParams<{ id: string }>()
  const [student, setStudent] = useState<Student | null>(null)
  const [workouts, setWorkouts] = useState<WorkoutSummary[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!id) return
    let active = true
    Promise.all([getStudentById(id), listStudentWorkouts(id)])
      .then(([item, list]) => { if (active) { setStudent(item); setWorkouts(list) } })
      .catch(err => { if (active) setError(errorMessage(err, 'Não foi possível carregar o aluno.')) })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [id])

  if (loading) return <section className="page-section"><div className="state-message"><p>Carregando aluno...</p></div></section>
  if (error || !student) return <section className="page-section"><div className="state-message error-state" role="alert"><p>{error || 'Aluno não encontrado.'}</p></div><Link className="button secondary back-button" to="/students">Voltar para alunos</Link></section>

  const lastCompletion = workouts
    .map(w => w.lastCompletedAt)
    .filter((value): value is string => Boolean(value))
    .sort()
    .at(-1)

  return <section className="page-section">
    <PageHeader title={student.name} action={<Link className="button secondary" to={`/students/${student.id}/edit`}><PencilSimple size={18} />Editar</Link>} />
    <div className="profile-card">
      <StudentAvatar name={student.name} />
      <div className="student-copy"><strong>{student.email}</strong><small>Aluno desde {formatDateTime(student.createdAt)}</small></div>
    </div>
    <div className="stat-row">
      <div className="stat-card"><span>Treinos ativos</span><strong>{workouts.length}</strong></div>
      <div className="stat-card"><span>Conclusões</span><strong>{workouts.reduce((sum, w) => sum + w.completionCount, 0)}</strong></div>
      <div className="stat-card"><span>Último treino concluído</span><strong className="stat-small">{lastCompletion ? formatDateTime(lastCompletion) : '—'}</strong></div>
    </div>
    <section className="home-section">
      <SectionHeader title="Treinos" action={<Link className="section-link" to={`/workouts/new?studentId=${student.id}`}><Plus size={16} />Montar treino</Link>} />
      {workouts.length === 0
        ? <div className="state-message"><h2>Nenhum treino atribuído</h2><p>Monte o primeiro treino deste aluno.</p><Link className="button" to={`/workouts/new?studentId=${student.id}`}><Plus size={19} weight="bold" />Montar treino</Link></div>
        : <WorkoutSummaryList workouts={workouts} linkTo={w => `/workouts/${w.id}`} />}
    </section>
  </section>
}

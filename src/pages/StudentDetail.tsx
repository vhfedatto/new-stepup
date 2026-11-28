import { PencilSimple, Plus } from '@phosphor-icons/react'
import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import BackLink, { useBackTarget } from '../components/BackLink'
import FeedbackBanner, { useRouteFeedback } from '../components/FeedbackBanner'
import PageHeader from '../components/PageHeader'
import SectionHeader from '../components/SectionHeader'
import StateMessage from '../components/StateMessage'
import StudentAvatar from '../components/StudentAvatar'
import WorkoutSummaryList from '../components/WorkoutSummaryList'
import { errorMessage } from '../services/api'
import { getStudentById, Student } from '../services/students'
import { listStudentWorkouts, WorkoutSummary } from '../services/workouts'
import { formatDate, formatDateTime } from '../utils/format'

/** Perfil do aluno para o personal: treinos atribuídos e acompanhamento das conclusões (STEP-21). */
export default function StudentDetail() {
  const { id } = useParams<{ id: string }>()
  const [student, setStudent] = useState<Student | null>(null)
  const [workouts, setWorkouts] = useState<WorkoutSummary[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [reloadKey, setReloadKey] = useState(0)
  const [feedback, setFeedback] = useRouteFeedback()
  const back = useBackTarget({ to: '/students', label: 'Alunos' })

  useEffect(() => {
    if (!id) return
    let active = true
    setLoading(true)
    setError('')
    Promise.all([getStudentById(id), listStudentWorkouts(id)])
      .then(([item, list]) => { if (active) { setStudent(item); setWorkouts(list) } })
      .catch(err => { if (active) setError(errorMessage(err, 'Não foi possível carregar o aluno.')) })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [id, reloadKey])

  if (loading) return <section className="page-section"><StateMessage kind="loading" text="Carregando aluno..." /></section>
  if (error || !student) return <section className="page-section"><BackLink {...back} /><StateMessage kind="error" text={error || 'Aluno não encontrado.'} onRetry={() => setReloadKey(key => key + 1)} /></section>

  const lastCompletion = workouts
    .map(w => w.lastCompletedAt)
    .filter((value): value is string => Boolean(value))
    .sort()
    .at(-1)
  const fromHere = { from: `/students/${student.id}`, fromLabel: 'Perfil do aluno' }
  const createWorkoutPath = `/workouts/new?studentId=${student.id}`

  return <section className="page-section">
    <BackLink {...back} />
    <PageHeader title={student.name} action={<Link className="button secondary icon-only-mobile" to={`/students/${student.id}/edit`} state={fromHere} aria-label="Editar aluno"><PencilSimple size={18} /><span>Editar</span></Link>} />
    <FeedbackBanner feedback={feedback} onDismiss={() => setFeedback(null)} />
    <div className="profile-card">
      <StudentAvatar name={student.name} />
      <div className="student-copy"><strong>{student.email}</strong><small>Aluno desde {formatDate(student.createdAt)}</small></div>
    </div>
    <div className="stat-row">
      <div className="stat-card"><span>Treinos ativos</span><strong>{workouts.length}</strong></div>
      <div className="stat-card"><span>Conclusões</span><strong>{workouts.reduce((sum, w) => sum + w.completionCount, 0)}</strong></div>
      <div className="stat-card"><span>Último treino concluído</span><strong className="stat-small">{lastCompletion ? formatDateTime(lastCompletion) : '—'}</strong></div>
    </div>

    <Link className="button page-cta" to={createWorkoutPath} state={fromHere}><Plus size={19} weight="bold" />Criar treino para este aluno</Link>

    <section className="home-section">
      <SectionHeader title="Treinos" />
      {workouts.length === 0
        ? <div className="home-student-list"><p className="inline-state">Nenhum treino atribuído ainda. O treino criado aparece aqui com o acompanhamento das conclusões.</p></div>
        : <WorkoutSummaryList workouts={workouts} linkTo={w => `/workouts/${w.id}`} linkState={fromHere} showStatus />}
    </section>
  </section>
}

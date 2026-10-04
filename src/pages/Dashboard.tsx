import { ArrowRight, ClipboardText, Plus } from '@phosphor-icons/react'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import SectionHeader from '../components/SectionHeader'
import StudentAvatar from '../components/StudentAvatar'
import WorkoutSummaryList from '../components/WorkoutSummaryList'
import { getSession } from '../services/session'
import { listStudents, Student } from '../services/students'
import { listWorkouts, WorkoutSummary } from '../services/workouts'

export default function Dashboard() {
  const [students, setStudents] = useState<Student[]>([])
  const [workouts, setWorkouts] = useState<WorkoutSummary[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(false)
  const firstName = getSession()?.user.name.split(' ')[0] ?? 'personal'

  useEffect(() => {
    let active = true
    Promise.all([listStudents(), listWorkouts()])
      .then(([studentItems, workoutItems]) => {
        if (!active) return
        setStudents(studentItems.slice(0, 3))
        // Acompanhamento: concluídos mais recentemente primeiro, depois os nunca concluídos.
        setWorkouts([...workoutItems].sort((a, b) => (b.lastCompletedAt ?? '').localeCompare(a.lastCompletedAt ?? '')).slice(0, 5))
      })
      .catch(() => { if (active) setError(true) })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [])

  return <section className="home-page">
    <header className="home-greeting">
      <h1>Olá, {firstName} <span aria-hidden="true">👋</span></h1>
      <p>Vamos cuidar da evolução dos seus alunos.</p>
    </header>

    <div className="home-layout">
      <div className="home-primary-column">
        <div className="primary-actions">
          <Link className="primary-action" to="/students/new">
            <span className="primary-action-icon"><Plus size={22} weight="bold" /></span>
            <span><strong>Adicionar aluno</strong><small>Comece um novo acompanhamento</small></span>
            <ArrowRight className="primary-action-arrow" size={21} />
          </Link>
          <Link className="primary-action secondary-action" to="/workouts/new">
            <span className="primary-action-icon"><ClipboardText size={22} weight="bold" /></span>
            <span><strong>Montar treino</strong><small>Escolha exercícios e atribua a um aluno</small></span>
            <ArrowRight className="primary-action-arrow" size={21} />
          </Link>
        </div>

        <section className="home-section">
          <SectionHeader title="Alunos" action={<Link className="section-link" to="/students">Ver todos <ArrowRight size={16} /></Link>} />
          <div className="home-student-list">
            {loading && <p className="inline-state">Carregando...</p>}
            {!loading && error && <p className="inline-state error-text" role="alert">Não foi possível carregar os dados. Tente recarregar a página.</p>}
            {!loading && !error && students.length === 0 && <p className="inline-state">Nenhum aluno cadastrado.</p>}
            {!loading && students.map(student => <Link className="home-student-row" to={`/students/${student.id}`} key={student.id}>
              <StudentAvatar name={student.name} />
              <span className="student-copy"><strong>{student.name}</strong><small>{student.email}</small></span>
              <ArrowRight size={18} aria-hidden="true" />
            </Link>)}
          </div>
        </section>
      </div>

      <aside className="home-secondary-column">
        <SectionHeader title="Acompanhamento" />
        {loading && <div className="home-student-list"><p className="inline-state">Carregando...</p></div>}
        {!loading && !error && workouts.length === 0 && <div className="coming-card">
          <span className="coming-card-icon"><ClipboardText size={22} weight="duotone" /></span>
          <div><strong>Nenhum treino atribuído</strong><p>Monte um treino para acompanhar as conclusões aqui.</p></div>
        </div>}
        {!loading && workouts.length > 0 && <WorkoutSummaryList workouts={workouts} linkTo={w => `/workouts/${w.id}`} showStudent />}
      </aside>
    </div>
  </section>
}

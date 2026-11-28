import { ArrowRight, Barbell, CheckCircle, Circle, ClipboardText, UserPlus, UsersThree } from '@phosphor-icons/react'
import { ReactNode, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import SectionHeader from '../components/SectionHeader'
import StateMessage from '../components/StateMessage'
import StudentAvatar from '../components/StudentAvatar'
import WorkoutSummaryList from '../components/WorkoutSummaryList'
import { Exercise, listExercises } from '../services/exercises'
import { getSession } from '../services/session'
import { listStudents, Student } from '../services/students'
import { listWorkouts, statsByStudent, WorkoutSummary } from '../services/workouts'
import { formatDate, plural } from '../utils/format'

type Data = { students: Student[]; workouts: WorkoutSummary[]; exercises: Exercise[] }

const fromHome = { from: '/dashboard', fromLabel: 'Início' }

function Shortcut({ to, icon, label, value }: { to: string; icon: ReactNode; label: string; value: ReactNode }) {
  return <Link className="shortcut" to={to}>
    <span className="shortcut-icon" aria-hidden="true">{icon}</span>
    <span className="shortcut-copy"><strong>{value}</strong><small>{label}</small></span>
  </Link>
}

/** Central de ações do personal: criar treino, alunos, exercícios e acompanhamento das conclusões. */
export default function Dashboard() {
  const [data, setData] = useState<Data | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(false)
  const [reloadKey, setReloadKey] = useState(0)
  const firstName = getSession()?.user.name.split(' ')[0] ?? 'personal'

  useEffect(() => {
    let active = true
    setLoading(true)
    setError(false)
    Promise.all([listStudents(), listWorkouts(), listExercises()])
      .then(([students, workouts, exercises]) => { if (active) setData({ students, workouts, exercises }) })
      .catch(() => { if (active) setError(true) })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [reloadKey])

  const stats = statsByStudent(data?.workouts ?? [])
  // Alunos sem treino primeiro: são o próximo passo do personal.
  const students = [...(data?.students ?? [])].sort((a, b) => Number(stats.has(a.id)) - Number(stats.has(b.id))).slice(0, 4)
  const completed = (data?.workouts ?? [])
    .filter(w => w.lastCompletedAt)
    .sort((a, b) => (b.lastCompletedAt ?? '').localeCompare(a.lastCompletedAt ?? ''))
    .slice(0, 5)
  const count = (value: number | undefined) => (loading || value === undefined ? '–' : value)

  const steps = data ? [
    { done: data.students.length > 0, label: 'Cadastrar um aluno', to: '/students/new' },
    { done: data.exercises.length > 0, label: 'Cadastrar exercícios', to: '/exercises/new' },
    { done: data.workouts.length > 0, label: 'Criar e atribuir o primeiro treino', to: '/workouts/new' },
  ] : []
  const setupPending = steps.some(step => !step.done)

  return <section className="home-page">
    <header className="home-greeting">
      <h1>Olá, {firstName}</h1>
    </header>

    <div className="primary-actions">
      <Link className="primary-action" to="/workouts/new" state={fromHome}>
        <span className="primary-action-icon"><ClipboardText size={22} weight="bold" /></span>
        <span><strong>Criar treino</strong><small>Escolha o aluno e os exercícios</small></span>
        <ArrowRight className="primary-action-arrow" size={21} />
      </Link>
      <Link className="primary-action secondary-action" to="/students/new">
        <span className="primary-action-icon"><UserPlus size={22} weight="bold" /></span>
        <span><strong>Adicionar aluno</strong><small>Cadastro com login próprio</small></span>
        <ArrowRight className="primary-action-arrow" size={21} />
      </Link>
    </div>

    <nav className="shortcut-grid" aria-label="Atalhos">
      <Shortcut to="/students" icon={<UsersThree size={20} weight="duotone" />} label="Alunos" value={count(data?.students.length)} />
      <Shortcut to="/workouts" icon={<ClipboardText size={20} weight="duotone" />} label="Treinos ativos" value={count(data?.workouts.length)} />
      <Shortcut to="/exercises" icon={<Barbell size={20} weight="duotone" />} label="Exercícios" value={count(data?.exercises.length)} />
    </nav>

    {error && <div className="home-section"><StateMessage kind="error" text="Não foi possível carregar seus dados agora." onRetry={() => setReloadKey(key => key + 1)} /></div>}

    {setupPending && <section className="home-section">
      <SectionHeader title="Primeiros passos" />
      <ol className="setup-steps">
        {steps.map(step => <li key={step.label} className={step.done ? 'done' : ''}>
          {step.done ? <CheckCircle size={22} weight="fill" aria-hidden="true" /> : <Circle size={22} aria-hidden="true" />}
          {step.done ? <span>{step.label}</span> : <Link to={step.to} state={fromHome}>{step.label}<ArrowRight size={16} aria-hidden="true" /></Link>}
        </li>)}
      </ol>
    </section>}

    {!error && <div className="home-layout">
      <section className="home-section home-primary-column">
        <SectionHeader title="Alunos" action={<Link className="section-link" to="/students">Ver todos <ArrowRight size={16} /></Link>} />
        <div className="home-student-list">
          {loading && <p className="inline-state">Carregando...</p>}
          {!loading && !error && students.length === 0 && <p className="inline-state">Nenhum aluno cadastrado. <Link className="inline-link" to="/students/new">Adicionar aluno</Link></p>}
          {!loading && students.map(student => {
            const info = stats.get(student.id)
            return <Link className="home-student-row" to={`/students/${student.id}`} state={fromHome} key={student.id}>
              <StudentAvatar name={student.name} />
              <span className="student-copy">
                <strong>{student.name}</strong>
                <small>{info ? `${plural(info.count, 'treino')}${info.lastCompletedAt ? ` · concluiu em ${formatDate(info.lastCompletedAt)}` : ''}` : student.email}</small>
              </span>
              {info ? <ArrowRight size={18} aria-hidden="true" /> : <span className="chip chip-warning">Sem treino</span>}
            </Link>
          })}
        </div>
      </section>

      <section className="home-section home-secondary-column">
        <SectionHeader title="Últimas conclusões" action={<Link className="section-link" to="/workouts">Treinos <ArrowRight size={16} /></Link>} />
        {loading && <div className="home-student-list"><p className="inline-state">Carregando...</p></div>}
        {!loading && !error && completed.length === 0 && <div className="home-student-list">
          <p className="inline-state">{data?.workouts.length ? 'Quando um aluno concluir um treino, ele aparece aqui.' : 'Crie um treino para acompanhar as conclusões aqui.'}</p>
        </div>}
        {!loading && completed.length > 0 && <WorkoutSummaryList workouts={completed} linkTo={w => `/workouts/${w.id}`} linkState={fromHome} showStudent />}
      </section>
    </div>}
  </section>
}

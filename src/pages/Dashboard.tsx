import { ArrowRight, Barbell, Check, CheckCircle, ClipboardText, Plus, UserPlus, UsersThree } from '@phosphor-icons/react'
import { CSSProperties, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import FeedbackBanner, { useRouteFeedback } from '../components/FeedbackBanner'
import SectionHeader from '../components/SectionHeader'
import StateMessage from '../components/StateMessage'
import StudentAvatar from '../components/StudentAvatar'
import { Exercise, listExercises } from '../services/exercises'
import { getSession } from '../services/session'
import { listStudents, Student } from '../services/students'
import { listWorkouts, statsByStudent, WorkoutSummary } from '../services/workouts'
import { timeAgo } from '../utils/visual'

type Data = { students: Student[]; workouts: WorkoutSummary[]; exercises: Exercise[] }

const fromHome = { from: '/dashboard', fromLabel: 'Início' }
const today = new Intl.DateTimeFormat('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date())

/** Central de ações do personal: criar treino, alunos, exercícios e acompanhamento das conclusões. */
export default function Dashboard() {
  const [data, setData] = useState<Data | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(false)
  const [reloadKey, setReloadKey] = useState(0)
  const firstName = getSession()?.user.name.split(' ')[0] ?? 'personal'
  const [feedback, setFeedback] = useRouteFeedback() // v1.1.2: boas-vindas após o cadastro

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
  const students = [...(data?.students ?? [])].sort((a, b) => Number(stats.has(a.id)) - Number(stats.has(b.id))).slice(0, 10)
  const completed = (data?.workouts ?? [])
    .filter(w => w.lastCompletedAt)
    .sort((a, b) => (b.lastCompletedAt ?? '').localeCompare(a.lastCompletedAt ?? ''))
    .slice(0, 5)
  const totalCompletions = (data?.workouts ?? []).reduce((sum, w) => sum + w.completionCount, 0)
  const count = (value: number | undefined) => (loading || value === undefined ? '–' : value)

  const steps = data ? [
    { done: data.students.length > 0, label: 'Aluno', to: '/students/new', icon: <UsersThree size={18} weight="bold" /> },
    { done: data.exercises.length > 0, label: 'Exercícios', to: '/exercises/new', icon: <Barbell size={18} weight="bold" /> },
    { done: data.workouts.length > 0, label: 'Treino', to: '/workouts/new', icon: <ClipboardText size={18} weight="bold" /> },
  ] : []
  const setupPending = steps.some(step => !step.done)
  const doneSteps = steps.filter(step => step.done).length

  return <section className="home-page dashboard">
    <header className="dash-hero">
      <svg className="hero-steps" viewBox="0 0 160 120" aria-hidden="true" focusable="false">
        <path d="M10 112H48V84H86V56H124V28" />
        <circle cx="142" cy="16" r="9" />
      </svg>
      <p className="hero-eyebrow">{today}</p>
      <h1>Olá, {firstName}</h1>
      <nav className="dash-stats" aria-label="Resumo">
        <Link to="/students"><strong>{count(data?.students.length)}</strong><span>alunos</span></Link>
        <Link to="/workouts"><strong>{count(data?.workouts.length)}</strong><span>treinos ativos</span></Link>
        <Link to="/workouts"><strong>{count(loading ? undefined : totalCompletions)}</strong><span>conclusões</span></Link>
      </nav>
      <div className="dash-actions">
        <Link className="button hero-button" to="/workouts/new" state={fromHome}><Plus size={20} weight="bold" />Criar treino</Link>
        <Link className="button hero-button ghost" to="/students/new"><UserPlus size={20} weight="bold" />Aluno</Link>
        <Link className="button hero-button ghost" to="/exercises"><Barbell size={20} weight="bold" />Exercícios</Link>
      </div>
    </header>

    {feedback && <div className="home-section"><FeedbackBanner feedback={feedback} onDismiss={() => setFeedback(null)} /></div>}
    {error && <div className="home-section"><StateMessage kind="error" text="Não foi possível carregar seus dados agora." onRetry={() => setReloadKey(key => key + 1)} /></div>}

    {setupPending && <section className="home-section setup-module" aria-label="Primeiros passos">
      <div className="setup-head"><strong>Primeiros passos</strong><span>{doneSteps}/3</span></div>
      <ol className="setup-track" style={{ '--progress': doneSteps / 3 } as CSSProperties}>
        {steps.map(step => <li key={step.label} className={step.done ? 'done' : ''}>
          {step.done
            ? <span className="setup-node" aria-label={`${step.label}: feito`}><Check size={16} weight="bold" /></span>
            : <Link className="setup-node" to={step.to} state={fromHome} aria-label={`${step.label}: cadastrar`}>{step.icon}</Link>}
          <span className="setup-label" aria-hidden="true">{step.label}</span>
        </li>)}
      </ol>
    </section>}

    {!error && <div className="home-layout">
      <section className="home-section home-primary-column">
        <SectionHeader title="Alunos" action={<Link className="section-link" to="/students">Ver todos <ArrowRight size={16} /></Link>} />
        {loading && <StateMessage kind="loading" text="Carregando alunos..." rows={1} />}
        {!loading && students.length === 0 && <div className="side-empty"><UsersThree size={22} weight="duotone" aria-hidden="true" /><p>Nenhum aluno ainda. <Link className="inline-link" to="/students/new">Adicionar aluno</Link></p></div>}
        {!loading && students.length > 0 && <ul className="student-rail stagger">
          {students.map((student, index) => {
            const info = stats.get(student.id)
            const state = !info ? 'none' : info.lastCompletedAt ? 'active' : 'pending'
            const label = !info ? 'sem treino' : info.lastCompletedAt ? `concluiu ${timeAgo(info.lastCompletedAt)}` : `${info.count} ${info.count === 1 ? 'treino' : 'treinos'}`
            return <li key={student.id} style={{ '--i': index } as CSSProperties}>
              <Link className={`rail-student ${state}`} to={`/students/${student.id}`} state={fromHome} aria-label={`${student.name}, ${label}`}>
                <span className="rail-ring"><StudentAvatar name={student.name} /></span>
                <strong>{student.name.split(' ')[0]}</strong>
                <small>{label}</small>
              </Link>
            </li>
          })}
          <li style={{ '--i': students.length } as CSSProperties}>
            <Link className="rail-student add" to="/students/new" aria-label="Adicionar aluno">
              <span className="rail-ring"><span className="student-avatar"><Plus size={20} weight="bold" /></span></span>
              <strong>Novo</strong>
              <small>aluno</small>
            </Link>
          </li>
        </ul>}
      </section>

      <section className="home-section home-secondary-column">
        <SectionHeader title="Últimas conclusões" action={<Link className="section-link" to="/workouts">Treinos <ArrowRight size={16} /></Link>} />
        {loading && <StateMessage kind="loading" text="Carregando conclusões..." rows={2} />}
        {!loading && completed.length === 0 && <div className="side-empty"><CheckCircle size={22} weight="duotone" aria-hidden="true" /><p>{data?.workouts.length ? 'As conclusões dos alunos aparecem aqui.' : 'Crie um treino para acompanhar as conclusões.'}</p></div>}
        {!loading && completed.length > 0 && <ol className="timeline activity stagger">
          {completed.map((workout, index) => <li key={workout.id} style={{ '--i': index } as CSSProperties}>
            <span className="timeline-dot" aria-hidden="true"><CheckCircle size={14} weight="fill" /></span>
            <Link className="timeline-link" to={`/workouts/${workout.id}`} state={{ ...fromHome, preview: workout }}>
              <StudentAvatar name={workout.studentName} />
              <span className="timeline-copy"><strong>{workout.name}</strong><small>{workout.studentName}</small></span>
              <span className="timeline-when">{workout.lastCompletedAt && timeAgo(workout.lastCompletedAt)}</span>
            </Link>
          </li>)}
        </ol>}
      </section>
    </div>}
  </section>
}

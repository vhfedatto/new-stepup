import { Barbell, CheckCircle, ListNumbers, StackSimple } from '@phosphor-icons/react'
import { useEffect, useRef, useState } from 'react'
import { Link, useLocation, useParams } from 'react-router-dom'
import BackLink from '../components/BackLink'
import CompleteAction from '../components/CompleteAction'
import SectionHeader from '../components/SectionHeader'
import StateMessage from '../components/StateMessage'
import SwapIcon from '../components/SwapIcon'
import WorkoutExerciseList from '../components/WorkoutExerciseList'
import WorkoutHero from '../components/WorkoutHero'
import { errorMessage } from '../services/api'
import { completeWorkout, getMyWorkout, listMyWorkouts, WorkoutDetail, WorkoutSession, WorkoutSummary } from '../services/workouts'
import { timeAgo } from '../utils/visual'

/** Treino na visão do aluno (STEP-16) com a ação "Concluir treino" (STEP-20). */
export default function MyWorkoutDetail() {
  const { id } = useParams<{ id: string }>()
  // Resumo vindo do card clicado: o cabeçalho aparece na hora (e recebe a expansão do card).
  const preview = (useLocation().state as { preview?: WorkoutSummary } | null)?.preview
  const [workout, setWorkout] = useState<WorkoutDetail | null>(null)
  const [summary, setSummary] = useState<WorkoutSummary | null>(preview && String(preview.id) === id ? preview : null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [completing, setCompleting] = useState(false)
  const [completed, setCompleted] = useState<WorkoutSession | null>(null)
  const [completeError, setCompleteError] = useState('')
  const inFlight = useRef(false)

  useEffect(() => {
    if (!id) return
    let active = true
    // O resumo (conclusões anteriores) é complementar: se falhar, o treino continua utilizável.
    Promise.all([getMyWorkout(id), listMyWorkouts().catch(() => [] as WorkoutSummary[])])
      .then(([item, list]) => {
        if (!active) return
        setWorkout(item)
        setSummary(current => list.find(w => w.id === item.id) ?? current)
      })
      .catch(err => { if (active) setError(errorMessage(err, 'Não foi possível carregar o treino.')) })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [id])

  async function handleComplete() {
    // Trava síncrona contra duplo clique; a garantia real contra duplicação é a Idempotency-Key.
    if (!id || inFlight.current) return
    inFlight.current = true
    setCompleting(true)
    setCompleteError('')
    try {
      const { session, replayed } = await completeWorkout(id)
      setCompleted(session)
      // Reflete a nova conclusão no estado exibido (replay = a mesma conclusão, não soma de novo).
      if (!replayed) setSummary(current => current ? { ...current, completionCount: current.completionCount + 1, lastCompletedAt: session.completedAt } : current)
    } catch (err) {
      // A chave pendente foi mantida: tentar de novo não gera conclusão duplicada.
      setCompleteError(errorMessage(err, 'Não foi possível registrar a conclusão. Tente novamente.'))
    } finally {
      inFlight.current = false
      setCompleting(false)
    }
  }

  const back = <BackLink to="/my-workouts" label="Meus treinos" />
  const name = workout?.name ?? summary?.name

  if (error) return <section className="page-section">{back}<StateMessage kind="error" text={error} /></section>
  if (loading && !name) return <section className="page-section">{back}<StateMessage kind="loading" text="Carregando treino..." /></section>

  const done = (summary?.completionCount ?? 0) > 0
  const totalSets = workout?.exercises.reduce((sum, item) => sum + item.sets, 0)

  return <section className="page-section">
    {back}
    <WorkoutHero
      morphName="student-workout"
      name={name ?? ''}
      status={summary && <span className={`hero-status${done ? ' done' : ''}`}>
        <SwapIcon active={done ? 'done' : 'pending'} icons={{ done: <CheckCircle size={16} weight="fill" />, pending: <Barbell size={16} weight="bold" /> }} />
        {done ? `Concluído ${summary.completionCount}x` : 'Ainda não concluído'}
      </span>}
      stats={[
        { icon: <ListNumbers size={16} weight="bold" />, value: workout ? workout.exercises.length : '–', label: 'exercícios' },
        { icon: <StackSimple size={16} weight="bold" />, value: totalSets ?? '–', label: 'séries' },
        { icon: <CheckCircle size={16} weight="bold" />, value: summary?.lastCompletedAt ? timeAgo(summary.lastCompletedAt) : '–', label: 'última vez' },
      ]}
    />

    <section className="home-section">
      <SectionHeader title="Siga a ordem" />
      {workout ? <WorkoutExerciseList items={workout.exercises} /> : <StateMessage kind="loading" text="Carregando exercícios..." />}
    </section>

    {workout && <section className="complete-panel" aria-live="polite">
      {completeError && !completed && <p className="form-error" role="alert">{completeError}</p>}
      <CompleteAction busy={completing} error={completeError} completedAt={completed?.completedAt ?? null} onComplete={handleComplete} />
      {completed && <Link className="button secondary" to="/my-workouts">Voltar para meus treinos</Link>}
    </section>}
  </section>
}

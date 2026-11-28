import { Barbell, CheckCircle } from '@phosphor-icons/react'
import { useEffect, useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import BackLink from '../components/BackLink'
import SectionHeader from '../components/SectionHeader'
import StateMessage from '../components/StateMessage'
import WorkoutExerciseList from '../components/WorkoutExerciseList'
import { errorMessage } from '../services/api'
import { completeWorkout, getMyWorkout, listMyWorkouts, WorkoutDetail, WorkoutSession, WorkoutSummary } from '../services/workouts'
import { completionLabel, formatDateTime, plural } from '../utils/format'

/** Treino na visão do aluno (STEP-16) com a ação "Concluir treino" (STEP-20). */
export default function MyWorkoutDetail() {
  const { id } = useParams<{ id: string }>()
  const [workout, setWorkout] = useState<WorkoutDetail | null>(null)
  const [summary, setSummary] = useState<WorkoutSummary | null>(null)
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
        setSummary(list.find(w => w.id === item.id) ?? null)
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

  if (loading) return <section className="page-section"><StateMessage kind="loading" text="Carregando treino..." /></section>
  if (error || !workout) return <section className="page-section">{back}<StateMessage kind="error" text={error || 'Treino não encontrado.'} /></section>

  return <section className="page-section">
    {back}
    <header className="workout-hero">
      <h1>{workout.name}</h1>
      <div className="workout-hero-meta">
        <span className="chip"><Barbell size={14} weight="bold" aria-hidden="true" />{plural(workout.exercises.length, 'exercício')}</span>
        {summary && <span className={`chip${summary.completionCount > 0 ? ' chip-done' : ''}`}>{summary.completionCount > 0 ? completionLabel(summary.completionCount, summary.lastCompletedAt) : 'Ainda não concluído'}</span>}
      </div>
    </header>

    <section className="home-section">
      <SectionHeader title="Siga a ordem" />
      <WorkoutExerciseList items={workout.exercises} />
    </section>

    <section className="complete-panel" aria-live="polite">
      {completed
        ? <div className="success-card" role="status">
            <CheckCircle size={28} weight="fill" />
            <div><strong>Treino concluído!</strong><p>Registrado em {formatDateTime(completed.completedAt)}. Seu personal já pode ver.</p></div>
          </div>
        : <>
            {completeError && <p className="form-error" role="alert">{completeError}</p>}
            <button className="button complete-button" type="button" onClick={handleComplete} disabled={completing} aria-busy={completing}>
              {completing ? <span className="spinner" aria-hidden="true" /> : <CheckCircle size={20} weight="bold" />}{completing ? 'Registrando...' : completeError ? 'Tentar novamente' : 'Concluir treino'}
            </button>
          </>}
      {completed && <Link className="button secondary" to="/my-workouts">Voltar para meus treinos</Link>}
    </section>
  </section>
}

import { CheckCircle } from '@phosphor-icons/react'
import { useEffect, useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import PageHeader from '../components/PageHeader'
import SectionHeader from '../components/SectionHeader'
import WorkoutExerciseList from '../components/WorkoutExerciseList'
import { errorMessage } from '../services/api'
import { completeWorkout, getMyWorkout, WorkoutDetail, WorkoutSession } from '../services/workouts'
import { formatDateTime } from '../utils/format'

/** Treino na visão do aluno (STEP-16) com a ação "Concluir treino" (STEP-20). */
export default function MyWorkoutDetail() {
  const { id } = useParams<{ id: string }>()
  const [workout, setWorkout] = useState<WorkoutDetail | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [completing, setCompleting] = useState(false)
  const [completed, setCompleted] = useState<WorkoutSession | null>(null)
  const [completeError, setCompleteError] = useState('')
  const inFlight = useRef(false)

  useEffect(() => {
    if (!id) return
    let active = true
    getMyWorkout(id)
      .then(item => { if (active) setWorkout(item) })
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
      const { session } = await completeWorkout(id)
      setCompleted(session)
    } catch (err) {
      // A chave pendente foi mantida: tentar de novo não gera conclusão duplicada.
      setCompleteError(errorMessage(err, 'Não foi possível registrar a conclusão. Tente novamente.'))
    } finally {
      inFlight.current = false
      setCompleting(false)
    }
  }

  if (loading) return <section className="page-section"><div className="state-message"><p>Carregando treino...</p></div></section>
  if (error || !workout) return <section className="page-section"><div className="state-message error-state" role="alert"><p>{error || 'Treino não encontrado.'}</p></div><Link className="button secondary back-button" to="/my-workouts">Voltar para meus treinos</Link></section>

  return <section className="page-section">
    <PageHeader title={workout.name} />
    <p className="page-subtitle">{workout.exercises.length} exercício(s) · siga a ordem abaixo</p>

    <section className="home-section">
      <SectionHeader title="Exercícios" />
      <WorkoutExerciseList items={workout.exercises} />
    </section>

    <section className="complete-panel" aria-live="polite">
      {completed
        ? <div className="success-card" role="status">
            <CheckCircle size={28} weight="duotone" />
            <div><strong>Treino concluído!</strong><p>Registrado em {formatDateTime(completed.completedAt)}. Seu personal já pode ver.</p></div>
          </div>
        : <>
            {completeError && <p className="form-error" role="alert">{completeError}</p>}
            <button className="button complete-button" type="button" onClick={handleComplete} disabled={completing}>
              <CheckCircle size={20} weight="bold" />{completing ? 'Registrando...' : completeError ? 'Tentar novamente' : 'Concluir treino'}
            </button>
          </>}
      {completed && <Link className="button secondary" to="/my-workouts">Voltar para meus treinos</Link>}
    </section>
  </section>
}

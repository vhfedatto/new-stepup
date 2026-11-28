import { ArrowDown, ArrowUp, Plus, Trash } from '@phosphor-icons/react'
import { FormEvent, useEffect, useState } from 'react'
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import BackLink, { BackState, useBackTarget } from '../components/BackLink'
import FeedbackBanner, { useRouteFeedback } from '../components/FeedbackBanner'
import { errorMessage } from '../services/api'
import { Exercise, listExercises } from '../services/exercises'
import { listStudents, Student } from '../services/students'
import { createWorkout } from '../services/workouts'

type Item = { key: number; exerciseId: number; sets: string; repetitions: string; restSeconds: string }
type ItemErrors = Partial<Record<'sets' | 'repetitions' | 'restSeconds', string>>

let nextKey = 1

function intIn(value: string, min: number, max: number) {
  if (!/^\d+$/.test(value.trim())) return false
  const n = Number(value)
  return n >= min && n <= max
}

/** Monta um treino e atribui a um aluno (STEPs 14 e 15). A ordem da lista é a ordem de execução. */
export default function WorkoutBuilder() {
  const navigate = useNavigate()
  const location = useLocation()
  const [params] = useSearchParams()
  const presetStudentId = params.get('studentId') ?? ''
  // Aberto a partir de um aluno: Voltar/Cancelar retornam ao perfil dele; senão, à tela de origem ou à lista de treinos.
  const back = useBackTarget(presetStudentId ? { to: `/students/${presetStudentId}`, label: 'Perfil do aluno' } : { to: '/workouts', label: 'Treinos' })
  const [feedback, setFeedback] = useRouteFeedback()
  const [students, setStudents] = useState<Student[]>([])
  const [exercises, setExercises] = useState<Exercise[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [studentId, setStudentId] = useState(presetStudentId)
  const [name, setName] = useState('')
  const [items, setItems] = useState<Item[]>([])
  const [toAdd, setToAdd] = useState('')
  const [errors, setErrors] = useState<{ studentId?: string; name?: string; items?: string; byItem: Record<number, ItemErrors> }>({ byItem: {} })
  const [submitError, setSubmitError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  useEffect(() => {
    let active = true
    Promise.all([listStudents(), listExercises()])
      .then(([studentList, exerciseList]) => {
        if (!active) return
        setStudents(studentList)
        // Pré-seleção inválida (aluno excluído ou de outro personal) volta para a escolha manual.
        setStudentId(current => studentList.some(s => String(s.id) === current) ? current : '')
        setExercises(exerciseList)
        if (exerciseList.length) setToAdd(String(exerciseList[0].id))
      })
      .catch(err => { if (active) setLoadError(errorMessage(err, 'Não foi possível carregar alunos e exercícios.')) })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [])

  const exerciseById = new Map(exercises.map(e => [e.id, e]))

  function addItem() {
    if (!toAdd) return
    setItems(current => [...current, { key: nextKey++, exerciseId: Number(toAdd), sets: '3', repetitions: '12', restSeconds: '60' }])
    setErrors(current => ({ ...current, items: undefined }))
  }

  function updateItem(key: number, field: keyof ItemErrors, value: string) {
    setItems(current => current.map(item => item.key === key ? { ...item, [field]: value } : item))
    setErrors(current => ({ ...current, byItem: { ...current.byItem, [key]: { ...current.byItem[key], [field]: undefined } } }))
  }

  function move(index: number, delta: number) {
    setItems(current => {
      const target = index + delta
      if (target < 0 || target >= current.length) return current
      const copy = [...current]
      ;[copy[index], copy[target]] = [copy[target], copy[index]]
      return copy
    })
  }

  function remove(key: number) {
    setItems(current => current.filter(item => item.key !== key))
  }

  function validate() {
    const next: typeof errors = { byItem: {} }
    if (!studentId) next.studentId = 'Escolha o aluno que vai receber o treino.'
    if (!name.trim()) next.name = 'Dê um nome ao treino.'
    else if (name.trim().length > 120) next.name = 'Máximo de 120 caracteres.'
    if (items.length === 0) next.items = 'Adicione pelo menos um exercício.'
    else if (items.length > 50) next.items = 'O treino pode ter no máximo 50 exercícios.'
    for (const item of items) {
      const e: ItemErrors = {}
      if (!intIn(item.sets, 1, 50)) e.sets = 'Séries: 1 a 50.'
      if (!intIn(item.repetitions, 1, 500)) e.repetitions = 'Repetições: 1 a 500.'
      if (item.restSeconds.trim() && !intIn(item.restSeconds, 0, 3600)) e.restSeconds = 'Descanso: 0 a 3600 s.'
      if (Object.keys(e).length) next.byItem[item.key] = e
    }
    setErrors(next)
    return !next.studentId && !next.name && !next.items && Object.keys(next.byItem).length === 0
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSubmitError('')
    if (!validate()) return
    setSubmitting(true)
    try {
      const created = await createWorkout({
        studentId: Number(studentId),
        name: name.trim(),
        exercises: items.map(item => ({
          exerciseId: item.exerciseId,
          sets: Number(item.sets),
          repetitions: Number(item.repetitions),
          ...(item.restSeconds.trim() ? { restSeconds: Number(item.restSeconds) } : {}),
        })),
      })
      // O detalhe do treino é onde o personal acompanha as conclusões; dali, Voltar retorna ao contexto de origem.
      const origin: BackState = presetStudentId || !(location.state as BackState | null)?.from
        ? { from: `/students/${created.studentId}`, fromLabel: 'Perfil do aluno' }
        : { from: back.to, fromLabel: back.label }
      navigate(`/workouts/${created.id}`, { state: { feedback: `Treino atribuído a ${created.studentName}.`, ...origin } })
    } catch (err) {
      setSubmitError(errorMessage(err, 'Não foi possível salvar o treino. Tente novamente.'))
    } finally {
      setSubmitting(false)
    }
  }

  const selectedStudent = students.find(s => String(s.id) === studentId)
  const builderPath = `/workouts/new${studentId ? `?studentId=${studentId}` : ''}`

  if (loading) return <div className="form-page wide"><section className="form-card"><div className="state-message">Carregando...</div></section></div>
  if (loadError) return <div className="form-page wide"><BackLink {...back} /><section className="form-card"><div className="state-message error-state" role="alert">{loadError}</div></section></div>
  if (students.length === 0) return <div className="form-page wide"><BackLink {...back} /><section className="form-card"><div className="state-message"><h2>Nenhum aluno cadastrado</h2><p>Cadastre um aluno antes de criar um treino.</p><Link className="button" to="/students/new"><Plus size={19} weight="bold" />Cadastrar aluno</Link></div></section></div>

  return <div className="form-page wide"><BackLink {...back} /><section className="form-card">
    <div className="form-heading"><p className="eyebrow">Treinos</p><h1>Criar treino</h1>{selectedStudent && <p className="form-subtitle">Para {selectedStudent.name}</p>}</div>
    <FeedbackBanner feedback={feedback} onDismiss={() => setFeedback(null)} />
    {submitError && <p className="form-error" role="alert">{submitError}</p>}
    <form onSubmit={handleSubmit} noValidate>
      <label htmlFor="workout-student">Aluno</label>
      <select id="workout-student" value={studentId} onChange={e => { setStudentId(e.target.value); setErrors(c => ({ ...c, studentId: undefined })) }} aria-invalid={Boolean(errors.studentId)} disabled={submitting}>
        <option value="">Selecione um aluno</option>
        {students.map(s => <option key={s.id} value={s.id}>{s.name} ({s.email})</option>)}
      </select>
      {errors.studentId && <span className="field-error">{errors.studentId}</span>}

      <label htmlFor="workout-name">Nome do treino</label>
      <input id="workout-name" value={name} placeholder="Ex.: Treino A - Inferiores" onChange={e => { setName(e.target.value); setErrors(c => ({ ...c, name: undefined })) }} aria-invalid={Boolean(errors.name)} disabled={submitting} />
      {errors.name && <span className="field-error">{errors.name}</span>}

      <label htmlFor="workout-add">Exercícios</label>
      {exercises.length === 0
        ? <p className="field-hint">Sua biblioteca está vazia. <Link className="inline-link" to="/exercises/new" state={{ from: builderPath, fromLabel: 'Criar treino' }}>Cadastre um exercício</Link> e volte para cá.</p>
        : <div className="add-row">
            <select id="workout-add" value={toAdd} onChange={e => setToAdd(e.target.value)} disabled={submitting}>
              {exercises.map(e => <option key={e.id} value={e.id}>{e.name}{e.muscleGroup ? ` — ${e.muscleGroup}` : ''}</option>)}
            </select>
            <button className="button secondary" type="button" onClick={addItem} disabled={submitting}><Plus size={18} />Adicionar</button>
          </div>}
      {errors.items && <span className="field-error">{errors.items}</span>}

      {items.length > 0 && <ol className="builder-list">
        {items.map((item, index) => {
          const exercise = exerciseById.get(item.exerciseId)
          const itemErrors = errors.byItem[item.key] ?? {}
          return <li className="builder-item" key={item.key}>
            <div className="builder-item-head">
              <span className="position-badge">{index + 1}</span>
              <div className="student-copy"><strong>{exercise?.name ?? 'Exercício'}</strong><small>{exercise?.muscleGroup ?? 'Sem grupo muscular'}</small></div>
              <div className="builder-item-actions">
                <button className="icon-button" type="button" aria-label={`Subir ${exercise?.name}`} onClick={() => move(index, -1)} disabled={index === 0 || submitting}><ArrowUp size={18} /></button>
                <button className="icon-button" type="button" aria-label={`Descer ${exercise?.name}`} onClick={() => move(index, 1)} disabled={index === items.length - 1 || submitting}><ArrowDown size={18} /></button>
                <button className="icon-button danger" type="button" aria-label={`Remover ${exercise?.name}`} onClick={() => remove(item.key)} disabled={submitting}><Trash size={18} /></button>
              </div>
            </div>
            <div className="builder-fields">
              <div><label htmlFor={`sets-${item.key}`}>Séries</label><input id={`sets-${item.key}`} inputMode="numeric" value={item.sets} onChange={e => updateItem(item.key, 'sets', e.target.value)} aria-invalid={Boolean(itemErrors.sets)} disabled={submitting} />{itemErrors.sets && <span className="field-error">{itemErrors.sets}</span>}</div>
              <div><label htmlFor={`reps-${item.key}`}>Repetições</label><input id={`reps-${item.key}`} inputMode="numeric" value={item.repetitions} onChange={e => updateItem(item.key, 'repetitions', e.target.value)} aria-invalid={Boolean(itemErrors.repetitions)} disabled={submitting} />{itemErrors.repetitions && <span className="field-error">{itemErrors.repetitions}</span>}</div>
              <div><label htmlFor={`rest-${item.key}`}>Descanso (s)</label><input id={`rest-${item.key}`} inputMode="numeric" placeholder="Opcional" value={item.restSeconds} onChange={e => updateItem(item.key, 'restSeconds', e.target.value)} aria-invalid={Boolean(itemErrors.restSeconds)} disabled={submitting} />{itemErrors.restSeconds && <span className="field-error">{itemErrors.restSeconds}</span>}</div>
            </div>
          </li>
        })}
      </ol>}

      <div className="form-actions">
        <button className="button secondary" type="button" onClick={() => navigate(back.to)} disabled={submitting}>Cancelar</button>
        <button className="button" type="submit" disabled={submitting}>{submitting ? 'Salvando...' : 'Salvar e atribuir'}</button>
      </div>
    </form>
  </section></div>
}

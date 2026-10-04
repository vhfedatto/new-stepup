import { FormEvent, useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { ApiError, errorMessage } from '../services/api'
import { createExercise, getExercise, updateExercise } from '../services/exercises'

type Values = { name: string; muscleGroup: string; description: string }
type FieldErrors = Partial<Record<keyof Values, string>>

const LIMITS: Record<keyof Values, number> = { name: 120, muscleGroup: 60, description: 1000 }

/** Cadastro e edição de exercício (STEP-11). */
export default function ExerciseFormPage() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const editing = Boolean(id)
  const [values, setValues] = useState<Values>({ name: '', muscleGroup: '', description: '' })
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({})
  const [loading, setLoading] = useState(editing)
  const [loadError, setLoadError] = useState('')
  const [submitError, setSubmitError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  useEffect(() => {
    if (!id) return
    let active = true
    getExercise(id)
      .then(item => { if (active) setValues({ name: item.name, muscleGroup: item.muscleGroup ?? '', description: item.description ?? '' }) })
      .catch(err => { if (active) setLoadError(errorMessage(err, 'Não foi possível encontrar esse exercício.')) })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [id])

  function update(field: keyof Values, value: string) {
    setValues(current => ({ ...current, [field]: value }))
    if (fieldErrors[field]) setFieldErrors(current => ({ ...current, [field]: undefined }))
    setSubmitError('')
  }

  function validate() {
    const errors: FieldErrors = {}
    if (!values.name.trim()) errors.name = 'Informe o nome do exercício.'
    for (const field of Object.keys(LIMITS) as (keyof Values)[]) {
      if (values[field].length > LIMITS[field]) errors[field] = `Máximo de ${LIMITS[field]} caracteres.`
    }
    setFieldErrors(errors)
    return Object.keys(errors).length === 0
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!validate()) return
    setSubmitting(true)
    const payload = { name: values.name.trim(), muscleGroup: values.muscleGroup.trim(), description: values.description.trim() }
    try {
      if (id) await updateExercise(id, payload)
      else await createExercise(payload)
      navigate('/exercises', { state: { feedback: id ? 'Exercício atualizado com sucesso.' : 'Exercício cadastrado com sucesso.' } })
    } catch (err) {
      if (err instanceof ApiError) setFieldErrors(err.fieldErrors as FieldErrors)
      setSubmitError(errorMessage(err, 'Não foi possível salvar o exercício. Tente novamente.'))
    } finally {
      setSubmitting(false)
    }
  }

  if (loading) return <section className="form-card"><div className="state-message">Carregando exercício...</div></section>
  if (loadError) return <section className="form-card"><div className="state-message error-state" role="alert">{loadError}</div><button className="button secondary back-button" type="button" onClick={() => navigate('/exercises')}>Voltar para exercícios</button></section>

  return <section className="form-card">
    <div className="form-heading"><p className="eyebrow">Biblioteca</p><h1>{editing ? 'Editar exercício' : 'Adicionar exercício'}</h1></div>
    {submitError && <p className="form-error" role="alert">{submitError}</p>}
    <form onSubmit={handleSubmit} noValidate>
      <label htmlFor="exercise-name">Nome</label>
      <input id="exercise-name" value={values.name} onChange={e => update('name', e.target.value)} aria-invalid={Boolean(fieldErrors.name)} aria-describedby={fieldErrors.name ? 'exercise-name-error' : undefined} disabled={submitting} />
      {fieldErrors.name && <span className="field-error" id="exercise-name-error">{fieldErrors.name}</span>}
      <label htmlFor="exercise-group">Grupo muscular (opcional)</label>
      <input id="exercise-group" value={values.muscleGroup} placeholder="Ex.: Pernas" onChange={e => update('muscleGroup', e.target.value)} aria-invalid={Boolean(fieldErrors.muscleGroup)} disabled={submitting} />
      {fieldErrors.muscleGroup && <span className="field-error">{fieldErrors.muscleGroup}</span>}
      <label htmlFor="exercise-description">Descrição (opcional)</label>
      <textarea id="exercise-description" rows={4} value={values.description} placeholder="Como executar, cuidados..." onChange={e => update('description', e.target.value)} aria-invalid={Boolean(fieldErrors.description)} disabled={submitting} />
      {fieldErrors.description && <span className="field-error">{fieldErrors.description}</span>}
      <div className="form-actions">
        <button className="button secondary" type="button" onClick={() => navigate('/exercises')} disabled={submitting}>Cancelar</button>
        <button className="button" type="submit" disabled={submitting}>{submitting ? 'Salvando...' : 'Salvar'}</button>
      </div>
    </form>
  </section>
}

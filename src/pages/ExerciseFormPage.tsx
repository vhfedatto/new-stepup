import { FormEvent, useEffect, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import BackLink, { useBackTarget } from '../components/BackLink'
import { useConfirm } from '../components/ConfirmDialog'
import RequiredMark, { RequiredNote } from '../components/RequiredMark'
import StateMessage from '../components/StateMessage'
import SubmitButton from '../components/SubmitButton'
import { ApiError, errorMessage } from '../services/api'
import { CATALOG, catalogFor, rememberRecentExercise } from '../services/exerciseCatalog'
import { createExercise, getExercise, updateExercise } from '../services/exercises'

type Values = { name: string; muscleGroup: string; description: string }
type FieldErrors = Partial<Record<keyof Values, string>>

const LIMITS: Record<keyof Values, number> = { name: 120, muscleGroup: 60, description: 1000 }
const EMPTY: Values = { name: '', muscleGroup: '', description: '' }

/** Cadastro e edição de exercício (STEP-11). */
export default function ExerciseFormPage() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const editing = Boolean(id)
  // Origem contextual: ex.: o Workout Builder com a biblioteca vazia volta para ele depois de salvar.
  const back = useBackTarget({ to: '/exercises', label: 'Exercícios' })
  const [values, setValues] = useState<Values>(EMPTY)
  const [initial, setInitial] = useState<Values>(EMPTY)
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({})
  const [loading, setLoading] = useState(editing)
  const [loadError, setLoadError] = useState('')
  const [submitError, setSubmitError] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [confirm, confirmDialog] = useConfirm()
  const formRef = useRef<HTMLFormElement>(null)
  const dirty = (Object.keys(EMPTY) as (keyof Values)[]).some(field => values[field] !== initial[field])

  useEffect(() => {
    if (!id) return
    let active = true
    getExercise(id)
      .then(item => {
        if (!active) return
        const loaded = { name: item.name, muscleGroup: item.muscleGroup ?? '', description: item.description ?? '' }
        setValues(loaded)
        setInitial(loaded)
      })
      .catch(err => { if (active) setLoadError(errorMessage(err, 'Não foi possível encontrar esse exercício.')) })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [id])

  function update(field: keyof Values, value: string) {
    // Nome do catálogo escolhido na sugestão: completa só os campos ainda vazios (nada é sobrescrito).
    const meta = field === 'name' && !editing ? catalogFor({ name: value }) : undefined
    setValues(current => ({
      ...current,
      [field]: value,
      ...(meta && !current.muscleGroup.trim() ? { muscleGroup: meta.muscleGroup } : {}),
      ...(meta && !current.description.trim() ? { description: meta.description } : {}),
    }))
    if (fieldErrors[field]) setFieldErrors(current => ({ ...current, [field]: undefined }))
    setSubmitError('')
  }

  function focusFirstInvalid() {
    requestAnimationFrame(() => formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus())
  }

  function validate() {
    const errors: FieldErrors = {}
    if (!values.name.trim()) errors.name = 'Informe o nome do exercício.'
    for (const field of Object.keys(LIMITS) as (keyof Values)[]) {
      if (values[field].length > LIMITS[field]) errors[field] = `Máximo de ${LIMITS[field]} caracteres.`
    }
    setFieldErrors(errors)
    const valid = Object.keys(errors).length === 0
    if (!valid) focusFirstInvalid()
    return valid
  }

  async function handleCancel() {
    if (dirty && !await confirm({ title: 'Descartar alterações?', message: 'Os dados preenchidos neste formulário serão perdidos.', confirmLabel: 'Descartar', cancelLabel: 'Continuar editando', tone: 'danger' })) return
    navigate(back.to)
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (submitting || !validate()) return
    setSubmitting(true)
    setSubmitError('')
    const payload = { name: values.name.trim(), muscleGroup: values.muscleGroup.trim(), description: values.description.trim() }
    try {
      const saved = id ? await updateExercise(id, payload) : await createExercise(payload)
      // Recém-criado/editado sempre aparece na biblioteca, mesmo que pareça registro de teste.
      if (saved?.id) rememberRecentExercise(saved.id)
      navigate(back.to, { state: { feedback: id ? 'Exercício atualizado.' : 'Exercício cadastrado.' } })
    } catch (err) {
      // Erro recuperável: os dados digitados ficam no formulário.
      if (err instanceof ApiError && Object.keys(err.fieldErrors).length > 0) {
        setFieldErrors(err.fieldErrors as FieldErrors)
        focusFirstInvalid()
      }
      setSubmitError(errorMessage(err, 'Não foi possível salvar o exercício. Tente novamente.'))
    } finally {
      setSubmitting(false)
    }
  }

  if (loading) return <div className="form-page"><section className="form-card"><StateMessage kind="loading" text="Carregando exercício..." /></section></div>
  if (loadError) return <div className="form-page"><BackLink {...back} /><section className="form-card"><StateMessage kind="error" text={loadError} onRetry={() => window.location.reload()} /></section></div>

  const describe = (field: keyof Values) => fieldErrors[field] ? `exercise-${field}-error` : undefined

  return <div className="form-page"><BackLink {...back} /><section className="form-card">
    <div className="form-heading"><h1>{editing ? 'Editar exercício' : 'Adicionar exercício'}</h1><RequiredNote /></div>
    {submitError && <p className="form-error" role="alert">{submitError}</p>}
    <form ref={formRef} onSubmit={handleSubmit} noValidate>
      <label htmlFor="exercise-name">Nome<RequiredMark /></label>
      <input id="exercise-name" list="exercise-catalog-names" autoComplete="off" value={values.name} placeholder="Ex.: Agachamento livre" onChange={e => update('name', e.target.value)} aria-required="true" aria-invalid={Boolean(fieldErrors.name)} aria-describedby={describe('name')} disabled={submitting} />
      <datalist id="exercise-catalog-names">{CATALOG.map(entry => <option key={entry.slug} value={entry.name}>{entry.muscleGroup}</option>)}</datalist>
      {fieldErrors.name && <span className="field-error" id="exercise-name-error">{fieldErrors.name}</span>}
      <label htmlFor="exercise-group">Grupo muscular (opcional)</label>
      <input id="exercise-group" value={values.muscleGroup} placeholder="Ex.: Pernas" onChange={e => update('muscleGroup', e.target.value)} aria-invalid={Boolean(fieldErrors.muscleGroup)} aria-describedby={describe('muscleGroup')} disabled={submitting} />
      {fieldErrors.muscleGroup && <span className="field-error" id="exercise-muscleGroup-error">{fieldErrors.muscleGroup}</span>}
      <label htmlFor="exercise-description">Descrição (opcional)</label>
      <textarea id="exercise-description" rows={4} value={values.description} placeholder="Como executar, cuidados..." onChange={e => update('description', e.target.value)} aria-invalid={Boolean(fieldErrors.description)} aria-describedby={describe('description')} disabled={submitting} />
      {fieldErrors.description && <span className="field-error" id="exercise-description-error">{fieldErrors.description}</span>}
      <div className="form-actions">
        <button className="button secondary" type="button" onClick={handleCancel} disabled={submitting}>Cancelar</button>
        <SubmitButton busy={submitting} label="Salvar" busyLabel="Salvando..." />
      </div>
    </form>
    {confirmDialog}
  </section></div>
}

import { FormEvent, useEffect, useState } from 'react'
import { Student } from '../../services/students'

type StudentFormValues = Omit<Student, 'id'>

type StudentFormProps = {
  mode: 'create' | 'edit'
  initialValues?: StudentFormValues
  loading?: boolean
  loadError?: string
  onSubmit: (values: StudentFormValues) => Promise<void>
  onCancel: () => void
}

const emptyValues: StudentFormValues = { name: '', email: '' }

export default function StudentForm({ mode, initialValues, loading = false, loadError = '', onSubmit, onCancel }: StudentFormProps) {
  const [values, setValues] = useState<StudentFormValues>(initialValues ?? emptyValues)
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<keyof StudentFormValues, string>>>({})
  const [submitError, setSubmitError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  useEffect(() => {
    if (initialValues) setValues(initialValues)
  }, [initialValues])

  function validate() {
    const errors: Partial<Record<keyof StudentFormValues, string>> = {}
    if (!values.name.trim()) errors.name = 'Informe o nome do aluno.'
    if (!values.email.trim()) errors.email = 'Informe o email do aluno.'
    else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values.email)) errors.email = 'Informe um email válido.'
    setFieldErrors(errors)
    return Object.keys(errors).length === 0
  }

  function updateField(field: keyof StudentFormValues, value: string) {
    setValues((current) => ({ ...current, [field]: value }))
    if (fieldErrors[field]) setFieldErrors((current) => ({ ...current, [field]: undefined }))
    setSubmitError('')
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!validate()) return
    setSubmitting(true)
    setSubmitError('')
    try {
      await onSubmit({ name: values.name.trim(), email: values.email.trim() })
    } catch (error) {
      setSubmitError(error instanceof Error ? error.message : 'Não foi possível salvar o aluno. Tente novamente.')
    } finally {
      setSubmitting(false)
    }
  }

  if (loading) return <section className="form-card"><div className="state-message">Carregando aluno...</div></section>
  if (loadError) return <section className="form-card"><div className="state-message error-state" role="alert">{loadError}</div><button className="button secondary" type="button" onClick={onCancel}>Voltar para alunos</button></section>

  return <section className="form-card">
    <div className="form-heading"><p className="eyebrow">StepUp</p><h1>{mode === 'create' ? 'Adicionar aluno' : 'Editar aluno'}</h1></div>
    {submitError && <p className="form-error" role="alert">{submitError}</p>}
    <form onSubmit={handleSubmit} noValidate>
      <label htmlFor="student-name">Nome</label>
      <input id="student-name" name="name" value={values.name} onChange={(event) => updateField('name', event.target.value)} aria-invalid={Boolean(fieldErrors.name)} aria-describedby={fieldErrors.name ? 'student-name-error' : undefined} disabled={submitting} />
      {fieldErrors.name && <span className="field-error" id="student-name-error">{fieldErrors.name}</span>}
      <label htmlFor="student-email">Email</label>
      <input id="student-email" name="email" type="email" value={values.email} onChange={(event) => updateField('email', event.target.value)} aria-invalid={Boolean(fieldErrors.email)} aria-describedby={fieldErrors.email ? 'student-email-error' : undefined} disabled={submitting} />
      {fieldErrors.email && <span className="field-error" id="student-email-error">{fieldErrors.email}</span>}
      <div className="form-actions">
        <button className="button secondary" type="button" onClick={onCancel} disabled={submitting}>Cancelar</button>
        <button className="button" type="submit" disabled={submitting}>{submitting ? 'Salvando...' : 'Salvar'}</button>
      </div>
    </form>
  </section>
}

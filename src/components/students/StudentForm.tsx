import { FormEvent, useEffect, useRef, useState } from 'react'
import { ApiError } from '../../services/api'
import { StudentInput } from '../../services/students'
import { useConfirm } from '../ConfirmDialog'
import RequiredMark, { RequiredNote } from '../RequiredMark'
import StateMessage from '../StateMessage'
import SubmitButton from '../SubmitButton'

type StudentFormValues = Required<StudentInput>
type FieldErrors = Partial<Record<keyof StudentFormValues, string>>

type StudentFormProps = {
  mode: 'create' | 'edit'
  initialValues?: StudentInput
  loading?: boolean
  loadError?: string
  onSubmit: (values: StudentInput) => Promise<void>
  onCancel: () => void
}

const emptyValues: StudentFormValues = { name: '', email: '', password: '' }

export default function StudentForm({ mode, initialValues, loading = false, loadError = '', onSubmit, onCancel }: StudentFormProps) {
  const [values, setValues] = useState<StudentFormValues>({ ...emptyValues, ...initialValues })
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({})
  const [submitError, setSubmitError] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [confirm, confirmDialog] = useConfirm()
  const formRef = useRef<HTMLFormElement>(null)
  const baseline = { ...emptyValues, ...initialValues, password: '' }
  const dirty = values.name !== baseline.name || values.email !== baseline.email || Boolean(values.password)

  useEffect(() => {
    if (initialValues) setValues({ ...emptyValues, ...initialValues, password: '' })
  }, [initialValues])

  function focusFirstInvalid() {
    requestAnimationFrame(() => formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus())
  }

  function validate() {
    const errors: FieldErrors = {}
    if (!values.name.trim()) errors.name = 'Informe o nome do aluno.'
    if (!values.email.trim()) errors.email = 'Informe o email do aluno.'
    else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values.email)) errors.email = 'Informe um email válido.'
    if (mode === 'create' && !values.password) errors.password = 'Defina a senha inicial do aluno.'
    else if (values.password && (values.password.length < 8 || values.password.length > 72)) errors.password = 'A senha deve ter entre 8 e 72 caracteres.'
    setFieldErrors(errors)
    const valid = Object.keys(errors).length === 0
    if (!valid) focusFirstInvalid()
    return valid
  }

  function updateField(field: keyof StudentFormValues, value: string) {
    setValues((current) => ({ ...current, [field]: value }))
    if (fieldErrors[field]) setFieldErrors((current) => ({ ...current, [field]: undefined }))
    setSubmitError('')
  }

  async function handleCancel() {
    if (dirty && !await confirm({ title: 'Descartar alterações?', message: 'Os dados preenchidos neste formulário serão perdidos.', confirmLabel: 'Descartar', cancelLabel: 'Continuar editando', tone: 'danger' })) return
    onCancel()
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (submitting || !validate()) return
    setSubmitting(true)
    setSubmitError('')
    try {
      await onSubmit({ name: values.name.trim(), email: values.email.trim(), password: values.password || undefined })
    } catch (error) {
      // Erro recuperável: os dados digitados ficam no formulário.
      if (error instanceof ApiError && Object.keys(error.fieldErrors).length > 0) {
        setFieldErrors(error.fieldErrors as FieldErrors)
        focusFirstInvalid()
      }
      setSubmitError(error instanceof Error ? error.message : 'Não foi possível salvar o aluno. Tente novamente.')
    } finally {
      setSubmitting(false)
    }
  }

  if (loading) return <section className="form-card"><StateMessage kind="loading" text="Carregando aluno..." /></section>
  if (loadError) return <section className="form-card"><StateMessage kind="error" text={loadError} action={<button className="button secondary" type="button" onClick={onCancel}>Voltar</button>} /></section>

  const describe = (field: keyof StudentFormValues, hint?: string) => fieldErrors[field] ? `student-${field}-error` : hint

  return <section className="form-card">
    <div className="form-heading"><h1>{mode === 'create' ? 'Adicionar aluno' : 'Editar aluno'}</h1><RequiredNote /></div>
    {submitError && <p className="form-error" role="alert">{submitError}</p>}
    <form ref={formRef} onSubmit={handleSubmit} noValidate>
      <label htmlFor="student-name">Nome<RequiredMark /></label>
      <input id="student-name" name="name" autoComplete="off" value={values.name} onChange={(event) => updateField('name', event.target.value)} aria-required="true" aria-invalid={Boolean(fieldErrors.name)} aria-describedby={describe('name')} disabled={submitting} />
      {fieldErrors.name && <span className="field-error" id="student-name-error">{fieldErrors.name}</span>}
      <label htmlFor="student-email">Email<RequiredMark /></label>
      <input id="student-email" name="email" type="email" inputMode="email" autoComplete="off" value={values.email} onChange={(event) => updateField('email', event.target.value)} aria-required="true" aria-invalid={Boolean(fieldErrors.email)} aria-describedby={describe('email')} disabled={submitting} />
      {fieldErrors.email && <span className="field-error" id="student-email-error">{fieldErrors.email}</span>}
      <label htmlFor="student-password">{mode === 'create' ? <>Senha inicial do aluno<RequiredMark /></> : 'Nova senha (opcional)'}</label>
      <input id="student-password" name="password" type="password" autoComplete="new-password" value={values.password} onChange={(event) => updateField('password', event.target.value)} aria-required={mode === 'create'} aria-invalid={Boolean(fieldErrors.password)} aria-describedby={describe('password', 'student-password-hint')} disabled={submitting} />
      {fieldErrors.password
        ? <span className="field-error" id="student-password-error">{fieldErrors.password}</span>
        : <span className="field-hint" id="student-password-hint">{mode === 'create' ? 'O aluno entra no StepUp com este email e senha (mínimo 8 caracteres).' : 'Deixe em branco para manter a senha atual.'}</span>}
      <div className="form-actions">
        <button className="button secondary" type="button" onClick={handleCancel} disabled={submitting}>Cancelar</button>
        <SubmitButton busy={submitting} label="Salvar" busyLabel="Salvando..." />
      </div>
    </form>
    {confirmDialog}
  </section>
}

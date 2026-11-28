import { ArrowCounterClockwise, ArrowDown, ArrowUp, Barbell, Plus, Trash } from '@phosphor-icons/react'
import { FormEvent, useEffect, useRef, useState } from 'react'
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import BackLink, { BackState, useBackTarget } from '../components/BackLink'
import { useConfirm } from '../components/ConfirmDialog'
import FeedbackBanner, { useRouteFeedback } from '../components/FeedbackBanner'
import RequiredMark, { RequiredNote } from '../components/RequiredMark'
import SubmitButton from '../components/SubmitButton'
import StateMessage from '../components/StateMessage'
import { errorMessage } from '../services/api'
import { GROUP_ORDER } from '../services/exerciseCatalog'
import { Exercise, listExercises } from '../services/exercises'
import { listStudents, Student } from '../services/students'
import { createWorkout } from '../services/workouts'
import { plural } from '../utils/format'

type Item = { key: number; exerciseId: number; sets: string; repetitions: string; restSeconds: string }
type ItemField = 'sets' | 'repetitions' | 'restSeconds'
type ItemErrors = Partial<Record<ItemField, string>>
type Errors = { studentId?: string; name?: string; items?: string; byItem: Record<number, ItemErrors> }

let nextKey = 1

function intIn(value: string, min: number, max: number) {
  if (!/^\d+$/.test(value.trim())) return false
  const n = Number(value)
  return n >= min && n <= max
}

const ITEM_FIELDS: { field: ItemField; label: string; id: string; placeholder?: string }[] = [
  { field: 'sets', label: 'Séries', id: 'sets' },
  { field: 'repetitions', label: 'Repetições', id: 'reps' },
  { field: 'restSeconds', label: 'Descanso (s)', id: 'rest', placeholder: 'Livre' },
]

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
  const [errors, setErrors] = useState<Errors>({ byItem: {} })
  const [removed, setRemoved] = useState<{ item: Item; index: number } | null>(null)
  const [submitError, setSubmitError] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const formRef = useRef<HTMLFormElement>(null)
  const [confirm, confirmDialog] = useConfirm()
  const listRef = useRef<HTMLOListElement>(null)
  const lastAdded = useRef<number | null>(null)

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

  // Exercício recém-adicionado: rola até ele para o personal ajustar séries e repetições.
  useEffect(() => {
    if (lastAdded.current === null) return
    listRef.current?.querySelector(`[data-key="${lastAdded.current}"]`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
    lastAdded.current = null
  }, [items])

  const exerciseById = new Map(exercises.map(e => [e.id, e]))
  // Seleção organizada por grupo muscular (mesma ordem da biblioteca); o rótulo de cada opção não muda.
  const exerciseGroups = [...exercises.reduce((map, exercise) => {
    const label = exercise.muscleGroup?.trim() || 'Sem grupo muscular'
    return map.set(label, [...(map.get(label) ?? []), exercise])
  }, new Map<string, Exercise[]>())].sort(([a], [b]) => {
    const rank = (label: string) => { const i = GROUP_ORDER.indexOf(label); return i === -1 ? GROUP_ORDER.length : i }
    return rank(a) - rank(b) || a.localeCompare(b, 'pt-BR')
  })
  const dirty = Boolean(name.trim() || items.length)

  function addItem() {
    if (!toAdd) return
    const key = nextKey++
    lastAdded.current = key
    setItems(current => [...current, { key, exerciseId: Number(toAdd), sets: '3', repetitions: '12', restSeconds: '60' }])
    setErrors(current => ({ ...current, items: undefined }))
    setRemoved(null)
  }

  function updateItem(key: number, field: ItemField, value: string) {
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

  // Remoção sem confirmação, mas com "Desfazer": evita perda acidental sem interromper o fluxo.
  function remove(index: number) {
    const item = items[index]
    if (!item) return
    setItems(items.filter((_, i) => i !== index))
    setRemoved({ item, index })
  }

  function undoRemove() {
    if (!removed) return
    setItems(current => [...current.slice(0, removed.index), removed.item, ...current.slice(removed.index)])
    setRemoved(null)
  }

  async function cancel() {
    if (dirty && !await confirm({ title: 'Descartar este treino?', message: 'O aluno, o nome e os exercícios escolhidos serão perdidos.', confirmLabel: 'Descartar', cancelLabel: 'Continuar editando', tone: 'danger' })) return
    navigate(back.to)
  }

  function validate() {
    const next: Errors = { byItem: {} }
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
    const valid = !next.studentId && !next.name && !next.items && Object.keys(next.byItem).length === 0
    // Leva o foco ao primeiro campo com erro (no celular, ele pode estar fora da tela).
    if (!valid) requestAnimationFrame(() => formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus())
    return valid
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (submitting) return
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
      // Erro recuperável: tudo o que foi preenchido continua no formulário.
      setSubmitError(errorMessage(err, 'Não foi possível salvar o treino. Tente novamente.'))
      window.scrollTo({ top: 0, behavior: 'smooth' })
    } finally {
      setSubmitting(false)
    }
  }

  const selectedStudent = students.find(s => String(s.id) === studentId)
  const builderPath = `/workouts/new${studentId ? `?studentId=${studentId}` : ''}`
  const hasFieldErrors = Boolean(errors.studentId || errors.name || errors.items || Object.keys(errors.byItem).some(key => Object.values(errors.byItem[Number(key)]).some(Boolean)))

  if (loading) return <div className="form-page wide"><section className="form-card"><StateMessage kind="loading" /></section></div>
  if (loadError) return <div className="form-page wide"><BackLink {...back} /><section className="form-card"><StateMessage kind="error" text={loadError} onRetry={() => window.location.reload()} /></section></div>
  if (students.length === 0) return <div className="form-page wide"><BackLink {...back} /><section className="form-card"><StateMessage kind="empty" title="Nenhum aluno cadastrado" text="Cadastre um aluno antes de criar um treino." action={<Link className="button" to="/students/new"><Plus size={19} weight="bold" />Adicionar aluno</Link>} /></section></div>

  return <div className="form-page wide builder-page">
    <BackLink {...back} />
    <header className="builder-header">
      <h1>Criar treino</h1>
      {selectedStudent && <p className="form-subtitle">Para {selectedStudent.name}</p>}
      <RequiredNote />
    </header>
    <FeedbackBanner feedback={feedback} onDismiss={() => setFeedback(null)} />
    {submitError && <p className="form-error" role="alert">{submitError}</p>}
    {!submitError && hasFieldErrors && <p className="form-error" role="alert">Revise os campos destacados.</p>}

    <form ref={formRef} className="builder-form" onSubmit={handleSubmit} noValidate>
      <section className="builder-block">
        <label htmlFor="workout-student">Aluno<RequiredMark /></label>
        <select id="workout-student" value={studentId} onChange={e => { setStudentId(e.target.value); setErrors(c => ({ ...c, studentId: undefined })) }} aria-required="true" aria-invalid={Boolean(errors.studentId)} disabled={submitting}>
          <option value="">Selecione um aluno</option>
          {students.map(s => <option key={s.id} value={s.id}>{s.name} ({s.email})</option>)}
        </select>
        {errors.studentId && <span className="field-error">{errors.studentId}</span>}

        <label htmlFor="workout-name">Nome do treino<RequiredMark /></label>
        <input id="workout-name" value={name} maxLength={160} placeholder="Ex.: Treino A - Inferiores" onChange={e => { setName(e.target.value); setErrors(c => ({ ...c, name: undefined })) }} aria-required="true" aria-invalid={Boolean(errors.name)} disabled={submitting} />
        {errors.name && <span className="field-error">{errors.name}</span>}
      </section>

      <section className="builder-block">
        <div className="builder-block-head">
          <label htmlFor="workout-add">Exercícios<RequiredMark /></label>
          {items.length > 0 && <span className="chip chip-done">{items.length}</span>}
        </div>
        {exercises.length === 0
          ? <p className="field-hint">Sua biblioteca está vazia. <Link className="inline-link" to="/exercises/new" state={{ from: builderPath, fromLabel: 'Criar treino' }}>Cadastre um exercício</Link> e volte para cá.</p>
          : <div className="add-row">
              <select id="workout-add" value={toAdd} onChange={e => setToAdd(e.target.value)} disabled={submitting}>
                {exerciseGroups.map(([label, items]) => <optgroup key={label} label={label}>
                  {items.map(e => <option key={e.id} value={e.id}>{e.name}{e.muscleGroup ? ` — ${e.muscleGroup}` : ''}</option>)}
                </optgroup>)}
              </select>
              <button className="button" type="button" onClick={addItem} disabled={submitting}><Plus size={18} weight="bold" />Adicionar</button>
            </div>}
        {errors.items && <span className="field-error">{errors.items}</span>}

        {removed && <div className="undo-bar" role="status">
          <span><strong>{exerciseById.get(removed.item.exerciseId)?.name ?? 'Exercício'}</strong> removido</span>
          <button type="button" onClick={undoRemove}><ArrowCounterClockwise size={16} weight="bold" />Desfazer</button>
        </div>}

        {items.length === 0
          ? <div className="builder-empty"><Barbell size={22} weight="duotone" aria-hidden="true" /><p>Escolha um exercício e toque em <strong>Adicionar</strong>. A ordem da lista é a ordem de execução.</p></div>
          : <ol className="builder-list" ref={listRef}>
              {items.map((item, index) => {
                const exercise = exerciseById.get(item.exerciseId)
                const itemErrors = errors.byItem[item.key] ?? {}
                const label = exercise?.name ?? 'exercício'
                return <li className={`builder-item${Object.values(itemErrors).some(Boolean) ? ' has-error' : ''}`} key={item.key} data-key={item.key}>
                  <div className="builder-item-head">
                    <span className="position-badge">{index + 1}</span>
                    <div className="student-copy"><strong>{exercise?.name ?? 'Exercício'}</strong><small>{exercise?.muscleGroup ?? 'Sem grupo muscular'}</small></div>
                    <div className="builder-item-actions">
                      <button className="icon-button" type="button" aria-label={`Subir ${label}`} onClick={() => move(index, -1)} disabled={index === 0 || submitting}><ArrowUp size={18} /></button>
                      <button className="icon-button" type="button" aria-label={`Descer ${label}`} onClick={() => move(index, 1)} disabled={index === items.length - 1 || submitting}><ArrowDown size={18} /></button>
                      <button className="icon-button danger" type="button" aria-label={`Remover ${label}`} onClick={() => remove(index)} disabled={submitting}><Trash size={18} /></button>
                    </div>
                  </div>
                  <div className="builder-fields">
                    {ITEM_FIELDS.map(({ field, label: fieldLabel, id, placeholder }) => <div key={field}>
                      <label htmlFor={`${id}-${item.key}`}>{fieldLabel}</label>
                      <input id={`${id}-${item.key}`} inputMode="numeric" placeholder={placeholder} value={item[field]} onFocus={e => e.target.select()} onChange={e => updateItem(item.key, field, e.target.value)} aria-invalid={Boolean(itemErrors[field])} disabled={submitting} />
                      {itemErrors[field] && <span className="field-error">{itemErrors[field]}</span>}
                    </div>)}
                  </div>
                </li>
              })}
            </ol>}
      </section>

      <div className="builder-savebar">
        <span className="builder-savebar-count">{plural(items.length, 'exercício')}</span>
        <div className="builder-savebar-actions">
          <button className="button secondary" type="button" onClick={cancel} disabled={submitting}>Cancelar</button>
          <SubmitButton busy={submitting} label="Salvar e atribuir" busyLabel="Salvando..." />
        </div>
      </div>
    </form>
    {confirmDialog}
  </div>
}

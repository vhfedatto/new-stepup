import { ArrowCounterClockwise, ArrowDown, ArrowUp, Barbell, CopySimple, Lock, Plus, Trash } from '@phosphor-icons/react'
import { FormEvent, useEffect, useRef, useState } from 'react'
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import BackLink, { BackState, useBackTarget } from '../components/BackLink'
import { useConfirm } from '../components/ConfirmDialog'
import ExercisePicker from '../components/ExercisePicker'
import FeedbackBanner, { useRouteFeedback } from '../components/FeedbackBanner'
import RequiredMark, { RequiredNote } from '../components/RequiredMark'
import StateMessage from '../components/StateMessage'
import StudentAvatar from '../components/StudentAvatar'
import SubmitButton from '../components/SubmitButton'
import { errorMessage } from '../services/api'
import { Exercise, listExercises } from '../services/exercises'
import { listStudents, Student } from '../services/students'
import { createWorkout, getWorkout, listWorkoutSessions, updateWorkout, WorkoutDetail } from '../services/workouts'
import { plural } from '../utils/format'

type Item = { key: number; exerciseId: number; sets: string; repetitions: string; restSeconds: string }
type ItemField = 'sets' | 'repetitions' | 'restSeconds'
type ItemErrors = Partial<Record<ItemField, string>>
type Errors = { studentId?: string; name?: string; items?: string; byItem: Record<number, ItemErrors> }
type KnownExercise = { name: string; muscleGroup: string | null }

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

/** Itens do treino persistido → itens editáveis do Builder (mesma ordem). */
function itemsFrom(workout: WorkoutDetail): Item[] {
  return workout.exercises.map(item => ({
    key: nextKey++,
    exerciseId: item.exerciseId,
    sets: String(item.sets),
    repetitions: String(item.repetitions),
    restSeconds: item.restSeconds === null || item.restSeconds === undefined ? '' : String(item.restSeconds),
  }))
}

const snapshot = (name: string, items: Item[]) => JSON.stringify([name.trim(), items.map(({ exerciseId, sets, repetitions, restSeconds }) => [exerciseId, sets, repetitions, restSeconds])])

/**
 * Monta (POST) ou edita (PUT) um treino. A ordem da lista é a ordem de execução.
 *  - /workouts/new[?studentId=]  → novo treino
 *  - /workouts/new?from=<id>     → novo treino a partir de uma cópia (mesmo aluno, estrutura pré-preenchida)
 *  - /workouts/:id/edit          → edição; aluno fixo; treino já concluído só muda o nome
 */
export default function WorkoutBuilder() {
  const navigate = useNavigate()
  const location = useLocation()
  const { id: editId } = useParams<{ id: string }>()
  const editing = Boolean(editId)
  const [params] = useSearchParams()
  const copyFrom = editing ? null : params.get('from')
  const presetStudentId = params.get('studentId') ?? ''
  const back = useBackTarget(editing
    ? { to: `/workouts/${editId}`, label: 'Treino' }
    : presetStudentId ? { to: `/students/${presetStudentId}`, label: 'Perfil do aluno' } : { to: '/workouts', label: 'Treinos' })
  const [feedback, setFeedback] = useRouteFeedback()
  const [students, setStudents] = useState<Student[]>([])
  const [exercises, setExercises] = useState<Exercise[]>([])
  const [source, setSource] = useState<WorkoutDetail | null>(null)
  const [completions, setCompletions] = useState(0)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [studentId, setStudentId] = useState(presetStudentId)
  const [name, setName] = useState('')
  const [items, setItems] = useState<Item[]>([])
  const [initial, setInitial] = useState(snapshot('', []))
  const [pickerOpen, setPickerOpen] = useState(false)
  const [errors, setErrors] = useState<Errors>({ byItem: {} })
  const [removed, setRemoved] = useState<{ item: Item; index: number } | null>(null)
  const [freshKeys, setFreshKeys] = useState<Set<number>>(new Set())
  const [submitError, setSubmitError] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const formRef = useRef<HTMLFormElement>(null)
  const [confirm, confirmDialog] = useConfirm()
  const listRef = useRef<HTMLOListElement>(null)
  const firstAdded = useRef<number | null>(null)

  useEffect(() => {
    let active = true
    const sourceId = editId ?? copyFrom
    Promise.all([
      listStudents(),
      listExercises(),
      sourceId ? getWorkout(sourceId) : Promise.resolve(null),
      editId ? listWorkoutSessions(editId) : Promise.resolve([]),
    ])
      .then(([studentList, exerciseList, workout, sessions]) => {
        if (!active) return
        setStudents(studentList)
        setExercises(exerciseList)
        setCompletions(sessions.length)
        if (workout) {
          setSource(workout)
          // Cópia: exercícios que saíram da biblioteca não podem entrar num treino novo.
          const activeIds = new Set(exerciseList.map(e => e.id))
          const allItems = itemsFrom(workout)
          const loadedItems = editing ? allItems : allItems.filter(item => activeIds.has(item.exerciseId))
          const dropped = allItems.length - loadedItems.length
          if (dropped > 0) setFeedback({ text: `${dropped === 1 ? '1 exercício desativado ficou' : `${dropped} exercícios desativados ficaram`} fora da cópia.`, tone: 'error' })
          const loadedName = editing ? workout.name : `${workout.name} (cópia)`
          setName(loadedName)
          setItems(loadedItems)
          setStudentId(String(workout.studentId))
          if (editing) setInitial(snapshot(loadedName, loadedItems))
        }
        // Pré-seleção inválida (aluno excluído ou de outro personal) volta para a escolha manual.
        if (!editing) setStudentId(current => studentList.some(s => String(s.id) === current) ? current : '')
      })
      .catch(err => { if (active) setLoadError(errorMessage(err, editing ? 'Não foi possível carregar o treino.' : 'Não foi possível carregar alunos e exercícios.')) })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [editId, copyFrom, editing])

  // Exercícios recém-adicionados: rola até o primeiro para o personal ajustar séries e repetições.
  useEffect(() => {
    if (firstAdded.current === null) return
    listRef.current?.querySelector(`[data-key="${firstAdded.current}"]`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
    firstAdded.current = null
  }, [items])

  // Nomes conhecidos: biblioteca ativa + itens do treino carregado (que podem ter exercício já desativado).
  const known = new Map<number, KnownExercise>(exercises.map(e => [e.id, { name: e.name, muscleGroup: e.muscleGroup }]))
  for (const item of source?.exercises ?? []) if (!known.has(item.exerciseId)) known.set(item.exerciseId, { name: item.name, muscleGroup: item.muscleGroup })
  const inWorkout = items.reduce((map, item) => map.set(item.exerciseId, (map.get(item.exerciseId) ?? 0) + 1), new Map<number, number>())
  // Treino já concluído: só o nome pode mudar (as conclusões referenciam o treino sem snapshot da estrutura).
  const locked = editing && completions > 0
  const dirty = editing ? snapshot(name, items) !== initial : Boolean(name.trim() || items.length)

  function addExercises(ids: number[]) {
    setPickerOpen(false)
    if (ids.length === 0) return
    const added = ids.map(exerciseId => ({ key: nextKey++, exerciseId, sets: '3', repetitions: '12', restSeconds: '60' }))
    firstAdded.current = added[0].key
    setFreshKeys(new Set(added.map(item => item.key)))
    setItems(current => [...current, ...added])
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
    if (dirty && !await confirm({ title: editing ? 'Descartar alterações?' : 'Descartar este treino?', message: editing ? 'As alterações feitas no treino serão perdidas.' : 'O aluno, o nome e os exercícios escolhidos serão perdidos.', confirmLabel: 'Descartar', cancelLabel: 'Continuar editando', tone: 'danger' })) return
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
    const exercisesPayload = items.map(item => ({
      exerciseId: item.exerciseId,
      sets: Number(item.sets),
      repetitions: Number(item.repetitions),
      ...(item.restSeconds.trim() ? { restSeconds: Number(item.restSeconds) } : {}),
    }))
    try {
      if (editing && editId) {
        await updateWorkout(editId, { name: name.trim(), exercises: exercisesPayload })
        navigate(`/workouts/${editId}`, { replace: true, state: { feedback: 'Treino atualizado.' } })
        return
      }
      const created = await createWorkout({ studentId: Number(studentId), name: name.trim(), exercises: exercisesPayload })
      // O detalhe do treino é onde o personal acompanha as conclusões; dali, Voltar retorna ao contexto de origem.
      const origin: BackState = presetStudentId || copyFrom || !(location.state as BackState | null)?.from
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
  const studentName = editing ? source?.studentName : selectedStudent?.name
  const builderPath = `/workouts/new${studentId ? `?studentId=${studentId}` : ''}`
  const hasFieldErrors = Boolean(errors.studentId || errors.name || errors.items || Object.keys(errors.byItem).some(key => Object.values(errors.byItem[Number(key)]).some(Boolean)))
  const title = editing ? 'Editar treino' : 'Criar treino'

  if (loading) return <div className="form-page wide"><section className="form-card"><StateMessage kind="loading" /></section></div>
  if (loadError) return <div className="form-page wide"><BackLink {...back} /><section className="form-card"><StateMessage kind="error" text={loadError} onRetry={() => window.location.reload()} /></section></div>
  if (!editing && students.length === 0) return <div className="form-page wide"><BackLink {...back} /><section className="form-card"><StateMessage kind="empty" title="Nenhum aluno cadastrado" text="Cadastre um aluno antes de criar um treino." action={<Link className="button" to="/students/new"><Plus size={19} weight="bold" />Adicionar aluno</Link>} /></section></div>

  return <div className="form-page wide builder-page">
    <BackLink {...back} />
    <header className="builder-header">
      <h1>{title}</h1>
      {studentName && <p className="form-subtitle">Para {studentName}</p>}
      <RequiredNote />
    </header>
    <FeedbackBanner feedback={feedback} onDismiss={() => setFeedback(null)} />
    {submitError && <p className="form-error" role="alert">{submitError}</p>}
    {!submitError && hasFieldErrors && <p className="form-error" role="alert">Revise os campos destacados.</p>}
    {locked && <div className="builder-lock" role="note">
      <Lock size={20} weight="duotone" aria-hidden="true" />
      <p>Este treino já foi concluído {completions === 1 ? '1 vez' : `${completions} vezes`}. Para preservar o histórico, só o nome pode mudar.</p>
      <Link className="button secondary" to={`/workouts/new?from=${editId}`}><CopySimple size={18} />Criar cópia</Link>
    </div>}

    <form ref={formRef} className="builder-form" onSubmit={handleSubmit} noValidate>
      <section className="builder-block">
        {editing
          ? <div className="builder-fixed-student">
              <span className="builder-fixed-label">Aluno</span>
              <span className="builder-fixed-value">{source && <StudentAvatar name={source.studentName} />}{source?.studentName}</span>
              <small>O aluno não muda na edição.</small>
            </div>
          : <>
              <label htmlFor="workout-student">Aluno<RequiredMark /></label>
              <select id="workout-student" value={studentId} onChange={e => { setStudentId(e.target.value); setErrors(c => ({ ...c, studentId: undefined })) }} aria-required="true" aria-invalid={Boolean(errors.studentId)} disabled={submitting}>
                <option value="">Selecione um aluno</option>
                {students.map(s => <option key={s.id} value={s.id}>{s.name} ({s.email})</option>)}
              </select>
              {errors.studentId && <span className="field-error">{errors.studentId}</span>}
            </>}

        <label htmlFor="workout-name">Nome do treino<RequiredMark /></label>
        <input id="workout-name" value={name} maxLength={160} placeholder="Ex.: Treino A - Inferiores" onChange={e => { setName(e.target.value); setErrors(c => ({ ...c, name: undefined })) }} aria-required="true" aria-invalid={Boolean(errors.name)} disabled={submitting} />
        {errors.name && <span className="field-error">{errors.name}</span>}
      </section>

      <section className="builder-block">
        <div className="builder-block-head">
          <h2 className="builder-block-title">Exercícios<RequiredMark /></h2>
          {items.length > 0 && <span className="chip chip-done">{items.length}</span>}
          {!locked && exercises.length > 0 && <button className="button secondary builder-pick" type="button" onClick={() => setPickerOpen(true)} disabled={submitting}><Plus size={18} weight="bold" />Escolher exercícios</button>}
        </div>
        {!locked && exercises.length === 0 && <p className="field-hint">Sua biblioteca está vazia. <Link className="inline-link" to="/exercises/new" state={{ from: builderPath, fromLabel: title }}>Cadastre um exercício</Link> e volte para cá.</p>}
        {errors.items && <span className="field-error">{errors.items}</span>}

        {removed && <div className="undo-bar" role="status">
          <span><strong>{known.get(removed.item.exerciseId)?.name ?? 'Exercício'}</strong> removido</span>
          <button type="button" onClick={undoRemove}><ArrowCounterClockwise size={16} weight="bold" />Desfazer</button>
        </div>}

        {items.length === 0
          ? <button type="button" className="builder-empty builder-empty-action" onClick={() => setPickerOpen(true)} disabled={submitting || exercises.length === 0}>
              <Barbell size={22} weight="duotone" aria-hidden="true" />
              <p>Nenhum exercício ainda. Toque para abrir a biblioteca; a ordem da lista será a ordem de execução.</p>
            </button>
          : <ol className="builder-list" ref={listRef}>
              {items.map((item, index) => {
                const exercise = known.get(item.exerciseId)
                const itemErrors = errors.byItem[item.key] ?? {}
                const label = exercise?.name ?? 'exercício'
                return <li className={`builder-item${Object.values(itemErrors).some(Boolean) ? ' has-error' : ''}${freshKeys.has(item.key) ? ' is-new' : ''}`} key={item.key} data-key={item.key}>
                  <div className="builder-item-head">
                    <span className="position-badge">{index + 1}</span>
                    <div className="student-copy"><strong>{exercise?.name ?? 'Exercício'}</strong><small>{exercise?.muscleGroup ?? 'Sem grupo muscular'}</small></div>
                    {!locked && <div className="builder-item-actions">
                      <button className="icon-button" type="button" aria-label={`Subir ${label}`} onClick={() => move(index, -1)} disabled={index === 0 || submitting}><ArrowUp size={18} /></button>
                      <button className="icon-button" type="button" aria-label={`Descer ${label}`} onClick={() => move(index, 1)} disabled={index === items.length - 1 || submitting}><ArrowDown size={18} /></button>
                      <button className="icon-button danger" type="button" aria-label={`Remover ${label}`} onClick={() => remove(index)} disabled={submitting}><Trash size={18} /></button>
                    </div>}
                  </div>
                  <div className="builder-fields">
                    {ITEM_FIELDS.map(({ field, label: fieldLabel, id, placeholder }) => <div key={field}>
                      <label htmlFor={`${id}-${item.key}`}>{fieldLabel}</label>
                      <input id={`${id}-${item.key}`} inputMode="numeric" placeholder={placeholder} value={item[field]} onFocus={e => e.target.select()} onChange={e => updateItem(item.key, field, e.target.value)} aria-invalid={Boolean(itemErrors[field])} disabled={submitting || locked} />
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
          <SubmitButton busy={submitting} label={editing ? 'Salvar alterações' : 'Salvar e atribuir'} busyLabel="Salvando..." disabled={editing && !dirty} />
        </div>
      </div>
    </form>
    {pickerOpen && <ExercisePicker exercises={exercises} inWorkout={inWorkout} onConfirm={addExercises} onClose={() => setPickerOpen(false)} />}
    {confirmDialog}
  </div>
}

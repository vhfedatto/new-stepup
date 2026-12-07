import { ArrowCounterClockwise, ArrowDown, ArrowUp, Barbell, Plus, Trash } from '@phosphor-icons/react'
import { FormEvent, useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import BackLink from '../components/BackLink'
import { useConfirm } from '../components/ConfirmDialog'
import ExercisePicker from '../components/ExercisePicker'
import FormDialog from '../components/FormDialog'
import RequiredMark, { RequiredNote } from '../components/RequiredMark'
import StateMessage from '../components/StateMessage'
import SubmitButton from '../components/SubmitButton'
import { ApiError, errorMessage } from '../services/api'
import { EQUIPMENT, GROUP_ORDER } from '../services/exerciseCatalog'
import { createMyExercise, Exercise, listMyExercises } from '../services/exercises'
import { createMyWorkout, getMyWorkout, LoadUnit, updateMyWorkout, WorkoutDetail, WorkoutItemInput } from '../services/workouts'
import { plural } from '../utils/format'

type Item = { key: number; exerciseId: number; sets: string; repetitions: string; restSeconds: string; load: string; unit: LoadUnit; notes: string }
type ItemField = 'sets' | 'repetitions' | 'restSeconds' | 'load' | 'notes'
type ItemErrors = Partial<Record<ItemField, string>>
type Errors = { name?: string; description?: string; items?: string; byItem: Record<number, ItemErrors> }
type Known = { name: string; muscleGroup: string | null; equipment?: string | null }

let nextKey = 1

const MAX_LOAD: Record<LoadUnit, number> = { KG: 1000, LB: 2200 }

function intIn(value: string, min: number, max: number) {
  if (!/^\d+$/.test(value.trim())) return false
  const n = Number(value)
  return n >= min && n <= max
}

/** "60,5" ou "60.5" → 60.5; vazio → null (carga opcional). NaN = inválido. */
export function parseLoad(value: string): number | null {
  const text = value.trim().replace(',', '.')
  if (!text) return null
  // Sinal negativo é reconhecido para a mensagem certa ("maior que zero"), nunca enviado.
  return /^-?\d{1,4}(\.\d{1,2})?$/.test(text) ? Number(text) : Number.NaN
}

export function validateLoad(value: string, unit: LoadUnit): string | undefined {
  const load = parseLoad(value)
  if (load === null) return undefined
  if (Number.isNaN(load)) return 'Use até 2 casas decimais (ex.: 22,5).'
  if (load <= 0) return 'A carga precisa ser maior que zero.'
  if (load > MAX_LOAD[unit]) return `Máximo de ${MAX_LOAD[unit]} ${unit.toLowerCase()}.`
  return undefined
}

function itemsFrom(workout: WorkoutDetail): Item[] {
  return workout.exercises.map(item => ({
    key: nextKey++,
    exerciseId: item.exerciseId,
    sets: String(item.sets),
    repetitions: String(item.repetitions),
    restSeconds: item.restSeconds == null ? '' : String(item.restSeconds),
    load: item.load == null ? '' : String(item.load).replace('.', ','),
    unit: item.loadUnit ?? 'KG',
    notes: item.notes ?? '',
  }))
}

const snapshot = (name: string, description: string, items: Item[]) =>
  JSON.stringify([name.trim(), description.trim(), items.map(({ key: _key, ...rest }) => rest)])

/** Mapeia "exercises[2].load" da API para o item na mesma posição. */
function apiItemErrors(error: unknown, items: Item[]): Errors | null {
  if (!(error instanceof ApiError) || !error.fieldErrors) return null
  const next: Errors = { byItem: {} }
  for (const [path, message] of Object.entries(error.fieldErrors)) {
    const match = /^exercises\[(\d+)]\.(\w+)/.exec(path)
    if (match) {
      const item = items[Number(match[1])]
      if (!item) continue
      const field = (match[2] === 'loadUnit' ? 'load' : match[2]) as ItemField
      next.byItem[item.key] = { ...next.byItem[item.key], [field]: message }
    } else if (path === 'name') next.name = message
    else if (path === 'description') next.description = message
    else next.items = message
  }
  return next
}

/**
 * v0.1.2 — o aluno monta (POST) ou edita (PUT) o próprio treino: nome, descrição, exercícios do catálogo
 * global ou próprios, séries, repetições, descanso, carga opcional (kg/lb) e observação por exercício.
 * A ordem da lista é a ordem de execução. Nada é criado sem o botão "Salvar".
 */
export default function MyWorkoutBuilder() {
  const navigate = useNavigate()
  const { id: editId } = useParams<{ id: string }>()
  const editing = Boolean(editId)
  const back = editing ? { to: `/my-workouts/${editId}`, label: 'Treino' } : { to: '/my-workouts', label: 'Meus treinos' }
  const [exercises, setExercises] = useState<Exercise[]>([])
  const [source, setSource] = useState<WorkoutDetail | null>(null)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [items, setItems] = useState<Item[]>([])
  const [initial, setInitial] = useState(snapshot('', '', []))
  const [pickerOpen, setPickerOpen] = useState(false)
  const [creating, setCreating] = useState(false)
  const [errors, setErrors] = useState<Errors>({ byItem: {} })
  const [removed, setRemoved] = useState<{ item: Item; index: number } | null>(null)
  const [submitError, setSubmitError] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const formRef = useRef<HTMLFormElement>(null)
  const [confirm, confirmDialog] = useConfirm()

  useEffect(() => {
    let active = true
    Promise.all([listMyExercises(), editId ? getMyWorkout(editId) : Promise.resolve(null)])
      .then(([library, workout]) => {
        if (!active) return
        setExercises(library)
        if (workout) {
          if (workout.access && !workout.access.editable) {
            setLoadError('Este treino foi prescrito por um profissional e não pode ser editado. Você pode duplicá-lo como um treino seu.')
            return
          }
          const loaded = itemsFrom(workout)
          setSource(workout)
          setName(workout.name)
          setDescription(workout.description ?? '')
          setItems(loaded)
          setInitial(snapshot(workout.name, workout.description ?? '', loaded))
        }
      })
      .catch(err => { if (active) setLoadError(errorMessage(err, editing ? 'Não foi possível carregar o treino.' : 'Não foi possível carregar os exercícios.')) })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [editId, editing])

  const known = new Map<number, Known>(exercises.map(e => [e.id, { name: e.name, muscleGroup: e.muscleGroup, equipment: e.equipment }]))
  for (const item of source?.exercises ?? []) if (!known.has(item.exerciseId)) known.set(item.exerciseId, { name: item.name, muscleGroup: item.muscleGroup, equipment: item.equipment })
  const inWorkout = items.reduce((map, item) => map.set(item.exerciseId, (map.get(item.exerciseId) ?? 0) + 1), new Map<number, number>())
  const dirty = snapshot(name, description, items) !== initial

  function addExercises(ids: number[]) {
    setPickerOpen(false)
    if (ids.length === 0) return
    setItems(current => [...current, ...ids.map(exerciseId => ({ key: nextKey++, exerciseId, sets: '3', repetitions: '12', restSeconds: '60', load: '', unit: 'KG' as LoadUnit, notes: '' }))])
    setErrors(current => ({ ...current, items: undefined }))
    setRemoved(null)
  }

  function updateItem(key: number, patch: Partial<Item>, field?: ItemField) {
    setItems(current => current.map(item => item.key === key ? { ...item, ...patch } : item))
    if (field) setErrors(current => ({ ...current, byItem: { ...current.byItem, [key]: { ...current.byItem[key], [field]: undefined } } }))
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

  function remove(index: number) {
    const item = items[index]
    if (!item) return
    setItems(items.filter((_, i) => i !== index))
    setRemoved({ item, index })
  }

  async function cancel() {
    if (dirty && !await confirm({ title: editing ? 'Descartar alterações?' : 'Descartar este treino?', message: 'O que foi preenchido será perdido.', confirmLabel: 'Descartar', cancelLabel: 'Continuar editando', tone: 'danger' })) return
    navigate(back.to)
  }

  function validate() {
    const next: Errors = { byItem: {} }
    if (!name.trim()) next.name = 'Dê um nome ao treino.'
    else if (name.trim().length > 120) next.name = 'Máximo de 120 caracteres.'
    if (description.trim().length > 1000) next.description = 'Máximo de 1000 caracteres.'
    if (items.length === 0) next.items = 'Adicione pelo menos um exercício.'
    else if (items.length > 50) next.items = 'O treino pode ter no máximo 50 exercícios.'
    for (const item of items) {
      const e: ItemErrors = {}
      if (!intIn(item.sets, 1, 50)) e.sets = 'Séries: 1 a 50.'
      if (!intIn(item.repetitions, 1, 500)) e.repetitions = 'Repetições: 1 a 500.'
      if (item.restSeconds.trim() && !intIn(item.restSeconds, 0, 3600)) e.restSeconds = 'Descanso: 0 a 3600 s.'
      const load = validateLoad(item.load, item.unit)
      if (load) e.load = load
      if (item.notes.length > 300) e.notes = 'Máximo de 300 caracteres.'
      if (Object.keys(e).length) next.byItem[item.key] = e
    }
    setErrors(next)
    const valid = !next.name && !next.description && !next.items && Object.keys(next.byItem).length === 0
    if (!valid) requestAnimationFrame(() => formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus())
    return valid
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (submitting) return
    setSubmitError('')
    if (!validate()) return
    setSubmitting(true)
    const payload = {
      name: name.trim(),
      description: description.trim() || undefined,
      exercises: items.map((item): WorkoutItemInput => {
        const load = parseLoad(item.load)
        return {
          exerciseId: item.exerciseId,
          sets: Number(item.sets),
          repetitions: Number(item.repetitions),
          ...(item.restSeconds.trim() ? { restSeconds: Number(item.restSeconds) } : {}),
          ...(load !== null ? { load, loadUnit: item.unit } : {}),
          ...(item.notes.trim() ? { notes: item.notes.trim() } : {}),
        }
      }),
    }
    try {
      const saved = editing && editId ? await updateMyWorkout(editId, payload) : await createMyWorkout(payload)
      navigate(`/my-workouts/${saved.id}`, { replace: editing, state: { feedback: editing ? 'Treino atualizado.' : 'Treino criado. Quando quiser, é só iniciar.' } })
    } catch (err) {
      const mapped = apiItemErrors(err, items)
      if (mapped) setErrors(mapped)
      setSubmitError(errorMessage(err, 'Não foi possível salvar o treino. Tente novamente.'))
      window.scrollTo({ top: 0, behavior: 'smooth' })
    } finally {
      setSubmitting(false)
    }
  }

  const title = editing ? 'Editar treino' : 'Criar treino'
  const hasFieldErrors = Boolean(errors.name || errors.description || errors.items || Object.values(errors.byItem).some(e => Object.values(e).some(Boolean)))

  if (loading) return <div className="form-page wide"><section className="form-card"><StateMessage kind="loading" /></section></div>
  if (loadError) return <div className="form-page wide"><BackLink {...back} /><section className="form-card"><StateMessage kind="error" text={loadError} /></section></div>

  return <div className="form-page wide builder-page">
    <BackLink {...back} />
    <header className="builder-header">
      <h1>{title}</h1>
      <p className="form-subtitle">Seu treino: só você edita. A ordem da lista é a ordem de execução.</p>
      <RequiredNote />
    </header>
    {submitError && <p className="form-error" role="alert">{submitError}</p>}
    {!submitError && hasFieldErrors && <p className="form-error" role="alert">Revise os campos destacados.</p>}

    <form ref={formRef} className="builder-form" onSubmit={handleSubmit} noValidate>
      <section className="builder-block">
        <label htmlFor="workout-name">Nome do treino<RequiredMark /></label>
        <input id="workout-name" value={name} maxLength={120} placeholder="Ex.: Treino A - Peito e tríceps" onChange={e => { setName(e.target.value); setErrors(c => ({ ...c, name: undefined })) }} aria-required="true" aria-invalid={Boolean(errors.name)} disabled={submitting} />
        {errors.name && <span className="field-error">{errors.name}</span>}
        <label htmlFor="workout-description">Descrição (opcional)</label>
        <textarea id="workout-description" rows={2} maxLength={1000} value={description} placeholder="Ex.: foco em força, 4x por semana" onChange={e => { setDescription(e.target.value); setErrors(c => ({ ...c, description: undefined })) }} aria-invalid={Boolean(errors.description)} disabled={submitting} />
        {errors.description && <span className="field-error">{errors.description}</span>}
      </section>

      <section className="builder-block">
        <div className="builder-block-head">
          <h2 className="builder-block-title">Exercícios<RequiredMark /></h2>
          {items.length > 0 && <span className="chip chip-done">{items.length}</span>}
          <button className="button secondary builder-pick" type="button" onClick={() => setPickerOpen(true)} disabled={submitting}><Plus size={18} weight="bold" />Escolher exercícios</button>
        </div>
        <p className="field-hint">Não achou? <button type="button" className="inline-link" onClick={() => setCreating(true)} disabled={submitting}>Crie um exercício seu</button> (só você vê).</p>
        {errors.items && <span className="field-error">{errors.items}</span>}

        {removed && <div className="undo-bar" role="status">
          <span><strong>{known.get(removed.item.exerciseId)?.name ?? 'Exercício'}</strong> removido</span>
          <button type="button" onClick={() => { setItems(current => [...current.slice(0, removed.index), removed.item, ...current.slice(removed.index)]); setRemoved(null) }}><ArrowCounterClockwise size={16} weight="bold" />Desfazer</button>
        </div>}

        {items.length === 0
          ? <button type="button" className="builder-empty builder-empty-action" onClick={() => setPickerOpen(true)} disabled={submitting}>
              <Barbell size={22} weight="duotone" aria-hidden="true" />
              <p>Nenhum exercício ainda. Toque para abrir o catálogo.</p>
            </button>
          : <ol className="builder-list">
              {items.map((item, index) => {
                const exercise = known.get(item.exerciseId)
                const itemErrors = errors.byItem[item.key] ?? {}
                const label = exercise?.name ?? 'exercício'
                return <li className={`builder-item${Object.values(itemErrors).some(Boolean) ? ' has-error' : ''}`} key={item.key} data-key={item.key}>
                  <div className="builder-item-head">
                    <span className="position-badge">{index + 1}</span>
                    <div className="student-copy"><strong>{exercise?.name ?? 'Exercício'}</strong><small>{[exercise?.muscleGroup, exercise?.equipment].filter(Boolean).join(' · ') || 'Sem grupo muscular'}</small></div>
                    <div className="builder-item-actions">
                      <button className="icon-button" type="button" aria-label={`Subir ${label}`} onClick={() => move(index, -1)} disabled={index === 0 || submitting}><ArrowUp size={18} /></button>
                      <button className="icon-button" type="button" aria-label={`Descer ${label}`} onClick={() => move(index, 1)} disabled={index === items.length - 1 || submitting}><ArrowDown size={18} /></button>
                      <button className="icon-button danger" type="button" aria-label={`Remover ${label}`} onClick={() => remove(index)} disabled={submitting}><Trash size={18} /></button>
                    </div>
                  </div>
                  <div className="builder-fields">
                    <div>
                      <label htmlFor={`sets-${item.key}`}>Séries</label>
                      <input id={`sets-${item.key}`} inputMode="numeric" value={item.sets} onFocus={e => e.target.select()} onChange={e => updateItem(item.key, { sets: e.target.value }, 'sets')} aria-invalid={Boolean(itemErrors.sets)} disabled={submitting} />
                      {itemErrors.sets && <span className="field-error">{itemErrors.sets}</span>}
                    </div>
                    <div>
                      <label htmlFor={`reps-${item.key}`}>Repetições</label>
                      <input id={`reps-${item.key}`} inputMode="numeric" value={item.repetitions} onFocus={e => e.target.select()} onChange={e => updateItem(item.key, { repetitions: e.target.value }, 'repetitions')} aria-invalid={Boolean(itemErrors.repetitions)} disabled={submitting} />
                      {itemErrors.repetitions && <span className="field-error">{itemErrors.repetitions}</span>}
                    </div>
                    <div>
                      <label htmlFor={`rest-${item.key}`}>Descanso (s)</label>
                      <input id={`rest-${item.key}`} inputMode="numeric" placeholder="Livre" value={item.restSeconds} onFocus={e => e.target.select()} onChange={e => updateItem(item.key, { restSeconds: e.target.value }, 'restSeconds')} aria-invalid={Boolean(itemErrors.restSeconds)} disabled={submitting} />
                      {itemErrors.restSeconds && <span className="field-error">{itemErrors.restSeconds}</span>}
                    </div>
                    <div className="builder-load">
                      <label htmlFor={`load-${item.key}`}>Carga (opcional)</label>
                      <span className="load-input">
                        <input id={`load-${item.key}`} inputMode="decimal" placeholder="—" value={item.load} onChange={e => updateItem(item.key, { load: e.target.value }, 'load')} aria-invalid={Boolean(itemErrors.load)} disabled={submitting} />
                        <select aria-label={`Unidade da carga de ${label}`} value={item.unit} onChange={e => updateItem(item.key, { unit: e.target.value as LoadUnit }, 'load')} disabled={submitting}>
                          <option value="KG">kg</option>
                          <option value="LB">lb</option>
                        </select>
                      </span>
                      {itemErrors.load && <span className="field-error">{itemErrors.load}</span>}
                    </div>
                  </div>
                  <label htmlFor={`notes-${item.key}`} className="builder-notes-label">Observação (opcional)</label>
                  <input id={`notes-${item.key}`} maxLength={300} placeholder="Ex.: pegada fechada, cadência 3-1-1" value={item.notes} onChange={e => updateItem(item.key, { notes: e.target.value }, 'notes')} aria-invalid={Boolean(itemErrors.notes)} disabled={submitting} />
                  {itemErrors.notes && <span className="field-error">{itemErrors.notes}</span>}
                </li>
              })}
            </ol>}
      </section>

      <div className="builder-savebar">
        <span className="builder-savebar-count">{plural(items.length, 'exercício')}</span>
        <div className="builder-savebar-actions">
          <button className="button secondary" type="button" onClick={cancel} disabled={submitting}>Cancelar</button>
          <SubmitButton busy={submitting} label={editing ? 'Salvar alterações' : 'Salvar treino'} busyLabel="Salvando..." disabled={editing && !dirty} />
        </div>
      </div>
    </form>
    {pickerOpen && <ExercisePicker exercises={exercises} inWorkout={inWorkout} onConfirm={addExercises} onClose={() => setPickerOpen(false)} />}
    {creating && <CustomExerciseDialog onClose={() => setCreating(false)} onCreated={exercise => {
      setExercises(current => [...current, exercise].sort((a, b) => a.name.localeCompare(b.name, 'pt-BR')))
      setCreating(false)
      addExercises([exercise.id])
    }} />}
    {confirmDialog}
    {!editing && <p className="field-hint builder-footnote">Prefere começar de um treino do seu personal? Abra o treino e use <strong>Duplicar</strong>. <Link className="inline-link" to="/my-workouts">Ver meus treinos</Link></p>}
  </div>
}

/** Exercício próprio do aluno (privado): nome, grupo muscular, equipamento e descrição opcionais. */
export function CustomExerciseDialog({ onClose, onCreated }: { onClose: () => void; onCreated: (exercise: Exercise) => void }) {
  const [name, setName] = useState('')
  const [group, setGroup] = useState('')
  const [equipment, setEquipment] = useState('')
  const [description, setDescription] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (busy) return
    if (!name.trim()) { setFieldErrors({ name: 'Informe o nome do exercício.' }); return }
    setBusy(true)
    setError('')
    setFieldErrors({})
    try {
      onCreated(await createMyExercise({ name: name.trim(), muscleGroup: group || undefined, equipment: equipment || undefined, description: description.trim() || undefined }))
    } catch (err) {
      if (err instanceof ApiError) setFieldErrors(err.fieldErrors ?? {})
      setError(errorMessage(err, 'Não foi possível criar o exercício.'))
    } finally {
      setBusy(false)
    }
  }

  return <FormDialog title="Novo exercício" description="Fica na sua biblioteca pessoal; ninguém mais vê." onClose={onClose} busy={busy}>
    <form className="dialog-form" onSubmit={submit} noValidate>
      <label htmlFor="custom-name">Nome<RequiredMark /></label>
      <input id="custom-name" value={name} maxLength={120} onChange={e => setName(e.target.value)} aria-invalid={Boolean(fieldErrors.name)} disabled={busy} autoFocus />
      {fieldErrors.name && <span className="field-error">{fieldErrors.name}</span>}
      <label htmlFor="custom-group">Grupo muscular</label>
      <select id="custom-group" value={group} onChange={e => setGroup(e.target.value)} disabled={busy}>
        <option value="">Sem grupo</option>
        {GROUP_ORDER.map(g => <option key={g} value={g}>{g}</option>)}
      </select>
      <label htmlFor="custom-equipment">Equipamento</label>
      <select id="custom-equipment" value={equipment} onChange={e => setEquipment(e.target.value)} disabled={busy}>
        <option value="">Não informado</option>
        {EQUIPMENT.map(item => <option key={item} value={item}>{item}</option>)}
      </select>
      <label htmlFor="custom-description">Descrição (opcional)</label>
      <textarea id="custom-description" rows={2} maxLength={1000} value={description} onChange={e => setDescription(e.target.value)} disabled={busy} />
      {error && <p className="form-error" role="alert">{error}</p>}
      <div className="dialog-actions">
        <button className="button secondary" type="button" onClick={onClose} disabled={busy}>Cancelar</button>
        <SubmitButton busy={busy} label="Criar exercício" busyLabel="Criando..." />
      </div>
    </form>
  </FormDialog>
}

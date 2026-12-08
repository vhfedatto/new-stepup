import { ArrowLeft, Check, Minus, Plus } from '@phosphor-icons/react'
import { FormEvent, useId, useState } from 'react'
import { LoadMode, Row, toSetInput } from '../ExecutionExercise'
import { ExecutionItem, LoadUnit, SetInput } from '../../services/workouts'
import { formatClock } from '../../services/playerClock'
import { formatLoad } from '../../utils/format'

type Props = {
  item: ExecutionItem
  setNumber: number
  /** Última série planejada de um exercício pendente: salvar também conclui o exercício. */
  completes: boolean
  workedMs: number | null
  busy: boolean
  onSubmit: (set: SetInput, note: string) => void
  onBack: () => void
}

const decimal = (value: number) => String(value).replace('.', ',')

/**
 * Valores iniciais: o que foi PRESCRITO (reps e carga planejada), ou, a partir da 2ª série, a carga que o aluno
 * acabou de usar. Exercício sem carga planejada começa em "Não informar" (peso corporal não é obrigado a ter carga).
 */
function initialRow(item: ExecutionItem, setNumber: number): Row {
  const previous = (item.sets ?? []).at(setNumber - 2) ?? (item.sets ?? []).at(-1)
  const reps = setNumber <= item.prescribedSets ? item.prescribedReps : previous?.reps ?? item.prescribedReps
  const base = { reps: String(reps), rpe: '', rir: '', saved: false }
  if (previous && setNumber > 1) {
    if (previous.loadType === 'WEIGHT' && previous.load != null) return { ...base, mode: 'weight', load: decimal(previous.load), unit: previous.unit ?? 'KG' }
    if (previous.loadType === 'NONE') return { ...base, mode: 'none', load: '', unit: 'KG' }
  }
  if (item.prescribedLoad != null && item.prescribedLoadUnit) return { ...base, mode: 'weight', load: decimal(item.prescribedLoad), unit: item.prescribedLoadUnit }
  return { ...base, mode: 'unknown', load: '', unit: item.prescribedLoadUnit ?? 'KG' }
}

const MODES: { value: LoadMode; label: string }[] = [
  { value: 'weight', label: 'Com carga' },
  { value: 'none', label: 'Sem carga extra' },
  { value: 'unknown', label: 'Não informar' },
]

/** Registro de UMA série no player: confirma o prescrito em um toque, ou ajusta repetições, carga e observação. */
export default function SetLogForm({ item, setNumber, completes, workedMs, busy, onSubmit, onBack }: Props) {
  const [row, setRow] = useState<Row>(() => initialRow(item, setNumber))
  const [note, setNote] = useState(item.note ?? '')
  const [showNote, setShowNote] = useState(Boolean(item.note))
  const [showEffort, setShowEffort] = useState(false)
  const [invalid, setInvalid] = useState('')
  const uid = useId()
  const planned = initialRow(item, setNumber)
  const asPlanned = row.reps === planned.reps && !row.rpe.trim() && !row.rir.trim() && row.mode === planned.mode && row.load === planned.load && row.unit === planned.unit
  const plannedLoad = formatLoad(item.prescribedLoad, item.prescribedLoadUnit)

  function change(patch: Partial<Row>) {
    setRow(current => ({ ...current, ...patch }))
    setInvalid('')
  }

  function stepReps(delta: number) {
    const value = Number(row.reps) || 0
    change({ reps: String(Math.min(500, Math.max(1, value + delta))) })
  }

  function stepLoad(delta: number) {
    const value = Number(row.load.replace(',', '.')) || 0
    const next = Math.max(0, Math.round((value + delta) * 100) / 100)
    change({ load: next ? decimal(next) : '' })
  }

  function submit(event: FormEvent) {
    event.preventDefault()
    if (busy) return
    const body = toSetInput(row)
    if (typeof body === 'string') { setInvalid(body); return }
    if (note.length > 300) { setInvalid('A observação aceita até 300 caracteres.'); return }
    onSubmit(body, note.trim())
  }

  return <form className="player-log" onSubmit={submit} noValidate aria-labelledby={`${uid}-title`}>
    <div className="player-log-head">
      <h2 id={`${uid}-title`}>Como foi a série {setNumber}?</h2>
      {workedMs !== null && <span className="player-log-time">Tempo {formatClock(workedMs)}</span>}
    </div>
    <p className="player-log-hint">{asPlanned ? 'Valores prescritos. Se fez assim, é só confirmar.' : 'Valores ajustados para o que você fez.'}</p>

    <div className="player-log-fields">
      <div className="player-field">
        <label htmlFor={`${uid}-reps`}>Repetições</label>
        <div className="player-stepper">
          <button type="button" onClick={() => stepReps(-1)} disabled={busy || Number(row.reps) <= 1} aria-label="Uma repetição a menos"><Minus size={18} weight="bold" /></button>
          <input id={`${uid}-reps`} type="number" inputMode="numeric" min={1} max={500} value={row.reps} onFocus={e => e.currentTarget.select()} onChange={e => change({ reps: e.target.value })} disabled={busy} />
          <button type="button" onClick={() => stepReps(1)} disabled={busy || Number(row.reps) >= 500} aria-label="Uma repetição a mais"><Plus size={18} weight="bold" /></button>
        </div>
        <small>Prescrito: {item.prescribedReps}</small>
      </div>

      <fieldset className="player-field player-load" disabled={busy}>
        <legend>Carga usada</legend>
        <div className="player-load-modes" role="group" aria-label="Tipo de carga">
          {MODES.map(mode => <button key={mode.value} type="button" aria-pressed={row.mode === mode.value} onClick={() => change({ mode: mode.value })}>{mode.label}</button>)}
        </div>
        {row.mode === 'weight' && <div className="player-stepper player-load-value">
          <button type="button" onClick={() => stepLoad(row.unit === 'LB' ? -5 : -1)} aria-label="Diminuir a carga"><Minus size={18} weight="bold" /></button>
          <input aria-label="Carga" inputMode="decimal" placeholder="0" value={row.load} onFocus={e => e.currentTarget.select()} onChange={e => change({ load: e.target.value })} />
          <select aria-label="Unidade da carga" value={row.unit} onChange={e => change({ unit: e.target.value as LoadUnit })}>
            <option value="KG">kg</option>
            <option value="LB">lb</option>
          </select>
          <button type="button" onClick={() => stepLoad(row.unit === 'LB' ? 5 : 1)} aria-label="Aumentar a carga"><Plus size={18} weight="bold" /></button>
        </div>}
        <small>{plannedLoad ? `Planejado: ${plannedLoad}` : 'Sem carga planejada'}</small>
      </fieldset>
    </div>

    {showEffort
      ? <div className="player-effort">
          <div className="player-field">
            <label htmlFor={`${uid}-rpe`}>RPE (opcional)</label>
            <input id={`${uid}-rpe`} inputMode="decimal" placeholder="1 a 10" value={row.rpe} onChange={e => change({ rpe: e.target.value })} disabled={busy} />
          </div>
          <div className="player-field">
            <label htmlFor={`${uid}-rir`}>RIR (opcional)</label>
            <input id={`${uid}-rir`} inputMode="numeric" placeholder="0 a 10" value={row.rir} onChange={e => change({ rir: e.target.value })} disabled={busy} />
          </div>
        </div>
      : <button type="button" className="player-link-button" onClick={() => setShowEffort(true)}>Informar esforço (RPE/RIR)</button>}

    {completes && (showNote
      ? <div className="player-field">
          <label htmlFor={`${uid}-note`}>Observação do exercício (opcional)</label>
          <textarea id={`${uid}-note`} rows={2} maxLength={300} value={note} onChange={e => setNote(e.target.value)} disabled={busy} placeholder="Ex.: senti o ombro na última série" />
        </div>
      : <button type="button" className="player-link-button" onClick={() => setShowNote(true)}>Adicionar observação</button>)}

    {invalid && <p className="form-error" role="alert">{invalid}</p>}

    <div className="player-log-actions">
      <button type="button" className="button secondary" onClick={onBack} disabled={busy}><ArrowLeft size={16} weight="bold" />Voltar</button>
      <button type="submit" className="button player-primary" disabled={busy} aria-busy={busy}>
        {busy ? <span className="spinner" aria-hidden="true" /> : <Check size={18} weight="bold" />}
        {busy ? 'Salvando...' : completes ? 'Salvar e concluir exercício' : `Salvar série ${setNumber}`}
      </button>
    </div>
  </form>
}

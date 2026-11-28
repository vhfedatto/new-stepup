import { ArrowCounterClockwise, CaretDown, Check, Minus, Plus, Timer } from '@phosphor-icons/react'
import { FormEvent, useEffect, useState } from 'react'
import { ExecutionItem } from '../services/workouts'
import { formatRestShort } from '../utils/format'
import { categoryOf } from '../utils/visual'

type Props = {
  item: ExecutionItem
  open: boolean
  busy: boolean
  /** Outro exercício está sendo salvo: evita ações paralelas na mesma execução. */
  locked: boolean
  error: string
  onToggle: () => void
  onRecord: (reps: number[], note: string) => void
  onUndo: () => void
}

const MAX_SETS = 50

/**
 * Um exercício da execução (v0.1.8). Os campos vêm preenchidos com o prescrito, mas nada é registrado
 * sozinho: só o botão grava. Sem mudanças = "Concluir como prescrito"; com mudanças = "Registrar".
 */
export default function ExecutionExercise({ item, open, busy, locked, error, onToggle, onRecord, onUndo }: Props) {
  const prescribed = () => Array.from({ length: item.prescribedSets }, () => String(item.prescribedReps))
  const [reps, setReps] = useState<string[]>(() => item.performedReps?.map(String) ?? prescribed())
  const [note, setNote] = useState(item.note ?? '')
  const [invalid, setInvalid] = useState('')

  // Desfeito (ou recarregado de outro aparelho): volta ao que está salvo/prescrito.
  useEffect(() => {
    setReps(item.performedReps?.map(String) ?? Array.from({ length: item.prescribedSets }, () => String(item.prescribedReps)))
    setNote(item.note ?? '')
  }, [item.done, item.performedReps, item.note, item.prescribedSets, item.prescribedReps])

  const category = categoryOf(item.muscleGroup)
  const asPrescribed = reps.length === item.prescribedSets && reps.every(value => value.trim() === String(item.prescribedReps)) && !note.trim()
  const panelId = `exec-${item.position}`

  function submit(event: FormEvent) {
    event.preventDefault()
    if (busy || locked) return
    const values = reps.map(value => Number(value.trim()))
    if (values.some(value => !Number.isInteger(value) || value < 1 || value > 500)) {
      setInvalid('Cada série precisa de 1 a 500 repetições.')
      return
    }
    if (note.length > 300) { setInvalid('A observação aceita até 300 caracteres.'); return }
    setInvalid('')
    onRecord(values, note.trim())
  }

  return <li className={`exec-item${item.done ? ' done' : ''}${open ? ' open' : ''}`} aria-busy={busy}>
    <button className="exec-head" type="button" onClick={onToggle} aria-expanded={open} aria-controls={panelId}>
      <span className={`exec-order${item.done ? ' done' : ''}`} aria-hidden="true">{item.done ? <Check size={15} weight="bold" /> : item.position}</span>
      <span className={`category-tile tone-${category.tone}`} aria-hidden="true">{category.icon(18)}</span>
      <span className="exec-title">
        <strong>{item.name}</strong>
        <small>
          {item.done
            ? `Feito: ${item.performedReps?.join(' · ')} reps`
            : `${item.prescribedSets} × ${item.prescribedReps} reps · descanso ${formatRestShort(item.prescribedRest)}`}
        </small>
      </span>
      <span className={`chip${item.done ? ' chip-done' : ''}`}>{item.done ? 'Feito' : 'Pendente'}</span>
      <CaretDown className="exec-caret" size={16} weight="bold" aria-hidden="true" />
    </button>

    {open && <div className="exec-body" id={panelId}>
      {item.done
        ? <div className="exec-done">
            <ul className="exec-sets-done" aria-label="Repetições por série">
              {item.performedReps?.map((value, index) => <li key={index}><small>Série {index + 1}</small><b>{value}</b></li>)}
            </ul>
            {item.note && <p className="exec-note">“{item.note}”</p>}
            <button className="button secondary" type="button" onClick={onUndo} disabled={busy || locked}>
              {busy ? <span className="spinner" aria-hidden="true" /> : <ArrowCounterClockwise size={17} weight="bold" />}Desfazer registro
            </button>
          </div>
        : <form className="exec-form" onSubmit={submit} noValidate>
            <p className="exec-prescribed"><Timer size={14} weight="bold" aria-hidden="true" />Prescrito: {item.prescribedSets} séries de {item.prescribedReps} · ajuste o que você realmente fez.</p>
            <fieldset className="exec-sets" disabled={busy}>
              <legend className="visually-hidden">Repetições feitas em cada série de {item.name}</legend>
              {reps.map((value, index) => <div className="exec-set" key={index}>
                <label htmlFor={`${panelId}-set-${index}`}>Série {index + 1}</label>
                <input id={`${panelId}-set-${index}`} type="number" inputMode="numeric" min={1} max={500} value={value}
                  onChange={event => setReps(current => current.map((v, i) => i === index ? event.target.value : v))} />
              </div>)}
            </fieldset>
            <div className="exec-set-actions">
              <button className="button secondary small" type="button" onClick={() => setReps(current => current.slice(0, -1))} disabled={busy || reps.length <= 1} aria-label="Remover última série"><Minus size={15} weight="bold" />Série</button>
              <button className="button secondary small" type="button" onClick={() => setReps(current => [...current, current.at(-1) ?? String(item.prescribedReps)])} disabled={busy || reps.length >= MAX_SETS} aria-label="Adicionar série"><Plus size={15} weight="bold" />Série</button>
            </div>
            <label htmlFor={`${panelId}-note`}>Observação (opcional)</label>
            <textarea id={`${panelId}-note`} rows={2} maxLength={300} value={note} onChange={event => setNote(event.target.value)} disabled={busy} placeholder="Ex.: carga 20 kg, senti o joelho na última série" />
            {(invalid || error) && <p className="form-error" role="alert">{invalid || error}</p>}
            <button className="button exec-submit" type="submit" disabled={busy || locked} aria-busy={busy}>
              {busy ? <span className="spinner" aria-hidden="true" /> : <Check size={18} weight="bold" />}
              {busy ? 'Registrando...' : asPrescribed ? 'Concluir como prescrito' : 'Registrar exercício'}
            </button>
          </form>}
      {item.done && error && <p className="form-error" role="alert">{error}</p>}
    </div>}
  </li>
}

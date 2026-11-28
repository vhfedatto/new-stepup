import { ArrowCounterClockwise, CaretDown, Check, Minus, PencilSimple, Plus, Timer } from '@phosphor-icons/react'
import { FormEvent, useEffect, useRef, useState } from 'react'
import { ExecutionItem } from '../services/workouts'
import { formatRestShort } from '../utils/format'
import { categoryOf } from '../utils/visual'

type Props = {
  item: ExecutionItem
  /** Posição na sequência (1-based) e total, para "Exercício 2 de 6". */
  index: number
  total: number
  open: boolean
  /** Próximo pendente: o exercício "atual" da sessão. */
  current: boolean
  busy: boolean
  /** Outro exercício está sendo salvo / treino finalizado: evita ações paralelas na mesma execução. */
  locked: boolean
  /** Só leitura (treino já finalizado nesta tela). */
  readOnly?: boolean
  error: string
  onToggle: () => void
  onRecord: (reps: number[], note: string) => void
  onUndo: () => void
}

const MAX_SETS = 50

/** "3 × 12" quando todas as séries têm as mesmas reps; senão "12 · 10 · 8". */
export function setsLabel(reps: number[]) {
  if (reps.length > 0 && reps.every(value => value === reps[0])) return `${reps.length} × ${reps[0]}`
  return reps.join(' · ')
}

/**
 * Um exercício da execução (v0.1.8; refinado na v0.1.9).
 * Caminho padrão: um toque em "Feito como prescrito" (ação explícita, sem digitar nada).
 * Se algo mudou: "Ajustar" abre as séries (com − / +) e a observação. Nada é gravado sem o botão.
 * Exercício já registrado pode ser corrigido (novo registro sobrescreve o anterior) ou desfeito.
 */
export default function ExecutionExercise({ item, index, total, open, current, busy, locked, readOnly = false, error, onToggle, onRecord, onUndo }: Props) {
  const prescribed = () => Array.from({ length: item.prescribedSets }, () => String(item.prescribedReps))
  const saved = () => item.performedReps?.map(String) ?? prescribed()
  const [reps, setReps] = useState<string[]>(saved)
  const [note, setNote] = useState(item.note ?? '')
  const [editing, setEditing] = useState(false)
  const [invalid, setInvalid] = useState('')
  // Animação de confirmação só na transição pendente → feito (não ao carregar a página).
  const wasDone = useRef(item.done)
  const [justDone, setJustDone] = useState(false)

  useEffect(() => {
    setReps(item.performedReps?.map(String) ?? Array.from({ length: item.prescribedSets }, () => String(item.prescribedReps)))
    setNote(item.note ?? '')
    setEditing(false)
    setInvalid('')
    if (item.done && !wasDone.current) setJustDone(true)
    wasDone.current = item.done
  }, [item.done, item.performedReps, item.note, item.prescribedSets, item.prescribedReps])

  useEffect(() => { if (!open) setEditing(false) }, [open])

  const category = categoryOf(item.muscleGroup)
  const asPrescribed = reps.length === item.prescribedSets && reps.every(value => value.trim() === String(item.prescribedReps)) && !note.trim()
  const panelId = `exec-${item.position}`
  const disabled = busy || locked

  function submit(event?: FormEvent) {
    event?.preventDefault()
    if (disabled) return
    const values = reps.map(value => Number(value.trim()))
    if (values.some(value => !Number.isInteger(value) || value < 1 || value > 500)) {
      setInvalid('Cada série precisa de 1 a 500 repetições.')
      return
    }
    if (note.length > 300) { setInvalid('A observação aceita até 300 caracteres.'); return }
    setInvalid('')
    onRecord(values, note.trim())
  }

  function step(setIndex: number, delta: number) {
    setReps(list => list.map((value, i) => {
      if (i !== setIndex) return value
      const n = Number(value) || 0
      return String(Math.min(500, Math.max(1, n + delta)))
    }))
  }

  const meta = [item.muscleGroup, `${item.prescribedSets} × ${item.prescribedReps}`, item.prescribedRest != null ? `descanso ${formatRestShort(item.prescribedRest)}` : null]
    .filter(Boolean).join(' · ')

  const editor = <form className="exec-form" onSubmit={submit} noValidate>
    <fieldset className="exec-sets" disabled={busy}>
      <legend className="visually-hidden">Repetições feitas em cada série de {item.name}</legend>
      {reps.map((value, setIndex) => <div className="exec-set" key={setIndex}>
        <label htmlFor={`${panelId}-set-${setIndex}`}>Série {setIndex + 1}</label>
        <div className="exec-stepper">
          <button type="button" className="exec-step" onClick={() => step(setIndex, -1)} aria-label={`Menos uma repetição na ${setIndex + 1}ª série`} disabled={busy || Number(value) <= 1}><Minus size={14} weight="bold" /></button>
          <input id={`${panelId}-set-${setIndex}`} type="number" inputMode="numeric" min={1} max={500} value={value}
            onFocus={event => event.currentTarget.select()}
            onChange={event => setReps(current => current.map((v, i) => i === setIndex ? event.target.value : v))} />
          <button type="button" className="exec-step" onClick={() => step(setIndex, 1)} aria-label={`Mais uma repetição na ${setIndex + 1}ª série`} disabled={busy || Number(value) >= 500}><Plus size={14} weight="bold" /></button>
        </div>
      </div>)}
    </fieldset>
    <div className="exec-set-actions">
      <button className="button secondary small" type="button" onClick={() => setReps(current => current.slice(0, -1))} disabled={busy || reps.length <= 1} aria-label="Remover última série"><Minus size={15} weight="bold" />Série</button>
      <button className="button secondary small" type="button" onClick={() => setReps(current => [...current, current.at(-1) ?? String(item.prescribedReps)])} disabled={busy || reps.length >= MAX_SETS} aria-label="Adicionar série"><Plus size={15} weight="bold" />Série</button>
      {!asPrescribed && <button className="button secondary small exec-reset" type="button" onClick={() => { setReps(prescribed()); setNote('') }} disabled={busy}>Voltar ao prescrito</button>}
    </div>
    <label htmlFor={`${panelId}-note`}>Observação (opcional)</label>
    <textarea id={`${panelId}-note`} rows={2} maxLength={300} value={note} onChange={event => setNote(event.target.value)} disabled={busy} placeholder="Ex.: carga 20 kg, senti o joelho na última série" />
    {(invalid || error) && <p className="form-error" role="alert">{invalid || error}</p>}
    <div className="exec-form-actions">
      <button className="button secondary" type="button" onClick={() => { setEditing(false); setReps(saved()); setNote(item.note ?? ''); setInvalid('') }} disabled={busy}>Cancelar</button>
      <button className="button exec-submit" type="submit" disabled={disabled} aria-busy={busy}>
        {busy ? <span className="spinner" aria-hidden="true" /> : <Check size={18} weight="bold" />}
        {busy ? 'Salvando...' : item.done ? 'Salvar correção' : asPrescribed ? 'Concluir como prescrito' : 'Registrar exercício'}
      </button>
    </div>
  </form>

  return <li className={`exec-item${item.done ? ' done' : ''}${open ? ' open' : ''}${current ? ' current' : ''}${justDone ? ' just-done' : ''}`} aria-busy={busy} data-position={item.position}
    onAnimationEnd={event => { if (event.animationName === 'exec-confirm') setJustDone(false) }}>
    <button className="exec-head" type="button" onClick={onToggle} aria-expanded={open} aria-controls={panelId}>
      <span className={`exec-order${item.done ? ' done' : ''}`} aria-hidden="true">{item.done ? <Check size={15} weight="bold" /> : index}</span>
      <span className={`category-tile tone-${category.tone}`} aria-hidden="true">{category.icon(18)}</span>
      <span className="exec-title">
        <strong>{item.name}</strong>
        <small>{item.done ? `Feito: ${item.performedReps?.join(' · ')} reps` : meta}</small>
      </span>
      <span className={`chip${item.done ? ' chip-done' : current ? ' chip-current' : ''}`}>{item.done ? 'Feito' : current ? 'Agora' : 'Pendente'}</span>
      <CaretDown className="exec-caret" size={16} weight="bold" aria-hidden="true" />
    </button>

    {open && <div className="exec-body" id={panelId}>
      <p className="exec-position">Exercício {index} de {total}</p>
      {item.done && !editing && <div className="exec-done">
        <ul className="exec-sets-done" aria-label="Repetições por série">
          {item.performedReps?.map((value, setIndex) => <li key={setIndex}><small>Série {setIndex + 1}</small><b>{value}</b></li>)}
        </ul>
        <p className="exec-compare">Prescrito: {item.prescribedSets} × {item.prescribedReps} · Feito: {setsLabel(item.performedReps ?? [])}</p>
        {item.note && <p className="exec-note">“{item.note}”</p>}
        {!readOnly && <div className="exec-done-actions">
          <button className="button secondary small" type="button" onClick={() => setEditing(true)} disabled={disabled}><PencilSimple size={15} weight="bold" />Corrigir</button>
          <button className="button secondary small" type="button" onClick={onUndo} disabled={disabled}>
            {busy ? <span className="spinner" aria-hidden="true" /> : <ArrowCounterClockwise size={15} weight="bold" />}Desfazer registro
          </button>
        </div>}
        {error && <p className="form-error" role="alert">{error}</p>}
      </div>}

      {!item.done && !editing && <div className="exec-quick">
        <div className="exec-target">
          <span><b>{item.prescribedSets}</b><small>séries</small></span>
          <span aria-hidden="true" className="exec-times">×</span>
          <span><b>{item.prescribedReps}</b><small>reps</small></span>
          <span className="exec-rest"><Timer size={14} weight="bold" aria-hidden="true" />{item.prescribedRest != null ? formatRestShort(item.prescribedRest) : 'Livre'}<small>descanso</small></span>
        </div>
        {error && <p className="form-error" role="alert">{error}</p>}
        <button className="button exec-submit" type="button" onClick={() => submit()} disabled={disabled} aria-busy={busy}>
          {busy ? <span className="spinner" aria-hidden="true" /> : <Check size={18} weight="bold" />}
          {busy ? 'Registrando...' : 'Concluir como prescrito'}
        </button>
        <button className="button secondary exec-adjust" type="button" onClick={() => setEditing(true)} disabled={disabled}>
          <PencilSimple size={16} weight="bold" />Fiz diferente · ajustar
        </button>
      </div>}

      {editing && editor}
    </div>}
  </li>
}

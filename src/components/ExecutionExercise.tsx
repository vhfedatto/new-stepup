import { ArrowCounterClockwise, CaretDown, Check, CloudCheck, CloudSlash, FastForward, Minus, PencilSimple, Plus, Timer } from '@phosphor-icons/react'
import { FormEvent, useEffect, useRef, useState } from 'react'
import { ExecutionItem, LoadUnit, SetInput, SetView } from '../services/workouts'
import { formatLoad, formatRestShort, setLoadLabel } from '../utils/format'
import { categoryOf } from '../utils/visual'

/** unknown = carga não informada; none = sem carga adicional (peso corporal); weight = carga registrada. */
export type LoadMode = 'unknown' | 'none' | 'weight'

export type Row = { reps: string; mode: LoadMode; load: string; unit: LoadUnit; rpe: string; rir: string; saved: boolean }

type Props = {
  item: ExecutionItem
  /** Id da execução: chave do rascunho local das séries ainda não salvas. */
  executionId: number
  index: number
  total: number
  open: boolean
  current: boolean
  busy: boolean
  locked: boolean
  readOnly?: boolean
  error: string
  onToggle: () => void
  /** Registra o exercício inteiro (todas as séries) e marca como feito. */
  onRecord: (sets: SetInput[], note: string) => void
  /** Salva UMA série no servidor. true = salvo. */
  onSaveSet: (setNumber: number, set: SetInput) => Promise<boolean>
  onDeleteSet: (setNumber: number) => void
  onSkip: () => void
  onUndo: () => void
}

const MAX_SETS = 50

/** "3 × 12" quando todas as séries têm as mesmas reps; senão "12 · 10 · 8". */
export function setsLabel(reps: number[]) {
  if (reps.length > 0 && reps.every(value => value === reps[0])) return `${reps.length} × ${reps[0]}`
  return reps.join(' · ')
}

function parseDecimal(value: string) {
  const text = value.trim().replace(',', '.')
  if (!text) return null
  return /^\d{1,4}(\.\d{1,2})?$/.test(text) ? Number(text) : Number.NaN
}

const fromServer = (set: SetView): Row => ({
  reps: String(set.reps),
  mode: set.loadType === 'WEIGHT' ? 'weight' : set.loadType === 'NONE' ? 'none' : 'unknown',
  load: set.load == null ? '' : String(set.load).replace('.', ','),
  unit: set.unit ?? 'KG',
  rpe: set.rpe == null ? '' : String(set.rpe).replace('.', ','),
  rir: set.rir == null ? '' : String(set.rir),
  saved: true,
})

/** Série planejada: reps prescritas e, se houver, a carga prescrita (pré-preenchida, não salva). */
function planned(item: ExecutionItem): Row {
  const hasLoad = item.prescribedLoad != null && item.prescribedLoadUnit != null
  return {
    reps: String(item.prescribedReps), mode: hasLoad ? 'weight' : 'unknown',
    load: hasLoad ? String(item.prescribedLoad).replace('.', ',') : '', unit: item.prescribedLoadUnit ?? 'KG',
    rpe: '', rir: '', saved: false,
  }
}

/** Valida uma linha e devolve o corpo da API, ou a mensagem de erro. */
export function toSetInput(row: Row): SetInput | string {
  const reps = Number(row.reps.trim())
  if (!/^\d+$/.test(row.reps.trim()) || reps < 1 || reps > 500) return 'Repetições: 1 a 500.'
  const set: SetInput = { reps }
  if (row.mode === 'weight') {
    const load = parseDecimal(row.load)
    if (load === null) return 'Informe a carga ou escolha "sem carga" / "não informar".'
    if (Number.isNaN(load) || load <= 0) return 'Carga inválida (maior que zero, até 2 casas decimais).'
    if (load > (row.unit === 'LB' ? 2200 : 1000)) return `Carga máxima: ${row.unit === 'LB' ? '2200 lb' : '1000 kg'}.`
    Object.assign(set, { loadType: 'WEIGHT', load, unit: row.unit })
  } else if (row.mode === 'none') {
    set.loadType = 'NONE'
  }
  if (row.rpe.trim()) {
    const rpe = Number(row.rpe.trim().replace(',', '.'))
    if (!Number.isFinite(rpe) || rpe < 1 || rpe > 10 || Math.round(rpe * 2) !== rpe * 2) return 'RPE: 1 a 10, em passos de 0,5.'
    set.rpe = rpe
  }
  if (row.rir.trim()) {
    const rir = Number(row.rir.trim())
    if (!/^\d+$/.test(row.rir.trim()) || rir > 10) return 'RIR: 0 a 10.'
    set.rir = rir
  }
  return set
}

const draftKey = (executionId: number, position: number) => `stepup.execDraft.${executionId}.${position}`

function readDraft(executionId: number, position: number): Row[] | null {
  try {
    const raw = localStorage.getItem(draftKey(executionId, position))
    if (!raw) return null
    const rows = JSON.parse(raw) as Row[]
    return Array.isArray(rows) ? rows.map(row => ({ ...row, saved: false })) : null
  } catch {
    return null
  }
}

function writeDraft(executionId: number, position: number, rows: Row[] | null) {
  try {
    if (!rows || rows.every(row => row.saved)) localStorage.removeItem(draftKey(executionId, position))
    else localStorage.setItem(draftKey(executionId, position), JSON.stringify(rows))
  } catch { /* sem storage: o servidor continua sendo a fonte da verdade */ }
}

/** Servidor (séries salvas) + linhas locais ainda não salvas depois delas. */
function merge(item: ExecutionItem, local: Row[] | null): Row[] {
  const server = (item.sets ?? []).map(fromServer)
  const pending = (local ?? []).slice(server.length).filter(row => !row.saved)
  if (server.length === 0 && pending.length === 0) return Array.from({ length: item.prescribedSets }, () => planned(item))
  return [...server, ...pending]
}

const sameValues = (a: Row, b: Row) => a.reps === b.reps && a.mode === b.mode && a.load === b.load && a.unit === b.unit && a.rpe === b.rpe && a.rir === b.rir

/**
 * Um exercício da execução. v0.1.2: registro por SÉRIE (reps, carga com unidade ou "sem carga", RPE e RIR
 * opcionais). Cada série pode ser salva no servidor na hora ("Salvar série"); o que ainda não foi salvo
 * fica num rascunho local e é sinalizado ("não salva"), nunca dado como salvo. "Concluir" grava todas as
 * séries de uma vez. Também dá para pular o exercício.
 */
export default function ExecutionExercise({ item, executionId, index, total, open, current, busy, locked, readOnly = false, error, onToggle, onRecord, onSaveSet, onDeleteSet, onSkip, onUndo }: Props) {
  const [rows, setRows] = useState<Row[]>(() => merge(item, readDraft(executionId, item.position)))
  const [note, setNote] = useState(item.note ?? '')
  const [editing, setEditing] = useState(false)
  const [invalid, setInvalid] = useState<{ row: number | null; text: string } | null>(null)
  const [savingRow, setSavingRow] = useState<number | null>(null)
  const [showMore, setShowMore] = useState(false)
  const wasDone = useRef(item.done)
  const [justDone, setJustDone] = useState(false)

  // Resposta do servidor (salvar/concluir/desfazer, outro aparelho): séries salvas vêm de lá.
  useEffect(() => {
    setRows(current => merge(item, current))
    setNote(item.note ?? '')
    setInvalid(null)
    if (item.done) { setEditing(false); writeDraft(executionId, item.position, null) }
    if (item.done && !wasDone.current) setJustDone(true)
    wasDone.current = item.done
  }, [item, executionId])

  useEffect(() => { if (!open) setEditing(false) }, [open])

  // Rascunho local só do que o aluno mudou e ainda não salvou (as séries planejadas intocadas não contam).
  useEffect(() => {
    if (item.done || readOnly) return
    const plan = planned(item)
    const pristine = rows.length === item.prescribedSets && rows.every(row => !row.saved && sameValues(row, plan))
    writeDraft(executionId, item.position, pristine ? null : rows)
  }, [rows, executionId, item, readOnly])

  const category = categoryOf(item.muscleGroup)
  const panelId = `exec-${item.position}`
  const disabled = busy || locked || savingRow !== null
  const prescribedRow = planned(item)
  const asPrescribed = rows.length === item.prescribedSets && rows.every(row => sameValues({ ...row, saved: false }, prescribedRow)) && !note.trim()
  const unsaved = rows.filter(row => !row.saved).length
  const skipped = Boolean(item.skipped)

  function update(rowIndex: number, patch: Partial<Row>) {
    setRows(list => list.map((row, i) => i === rowIndex ? { ...row, ...patch, saved: false } : row))
    setInvalid(null)
  }

  function step(rowIndex: number, delta: number) {
    const value = Number(rows[rowIndex]?.reps) || 0
    update(rowIndex, { reps: String(Math.min(500, Math.max(1, value + delta))) })
  }

  async function saveRow(rowIndex: number) {
    if (disabled) return
    const body = toSetInput(rows[rowIndex])
    if (typeof body === 'string') { setInvalid({ row: rowIndex, text: body }); return }
    if (rows.slice(0, rowIndex).some(row => !row.saved)) { setInvalid({ row: rowIndex, text: 'Salve as séries anteriores primeiro.' }); return }
    setSavingRow(rowIndex)
    const ok = await onSaveSet(rowIndex + 1, body)
    setSavingRow(null)
    if (ok) setRows(list => list.map((row, i) => i === rowIndex ? { ...row, saved: true } : row))
  }

  function removeLast() {
    const last = rows.at(-1)
    if (!last || rows.length <= 1) return
    if (last.saved && (item.sets?.length ?? 0) >= rows.length) onDeleteSet(rows.length)
    else setRows(list => list.slice(0, -1))
  }

  function submit(event?: FormEvent) {
    event?.preventDefault()
    if (disabled) return
    const sets: SetInput[] = []
    for (const [i, row] of rows.entries()) {
      const body = toSetInput(row)
      if (typeof body === 'string') { setInvalid({ row: i, text: `Série ${i + 1}: ${body}` }); return }
      sets.push(body)
    }
    if (note.length > 300) { setInvalid({ row: null, text: 'A observação aceita até 300 caracteres.' }); return }
    setInvalid(null)
    onRecord(sets, note.trim())
  }

  const prescribedLoad = formatLoad(item.prescribedLoad, item.prescribedLoadUnit)
  const meta = [item.muscleGroup, `${item.prescribedSets} × ${item.prescribedReps}${prescribedLoad ? ` · ${prescribedLoad}` : ''}`,
    item.prescribedRest != null ? `descanso ${formatRestShort(item.prescribedRest)}` : null].filter(Boolean).join(' · ')
  // "10 · 9 · 8 reps · máx. 60 kg": reps de cada série; a maior carga registrada (se houver), na unidade original.
  const heaviest = (item.sets ?? []).filter(set => set.loadType === 'WEIGHT' && set.loadKg != null).sort((a, b) => b.loadKg! - a.loadKg!)[0]
  const doneSummary = `${(item.performedReps ?? []).join(' · ')} reps${heaviest ? ` · máx. ${formatLoad(heaviest.load, heaviest.unit)}` : ''}`

  const editor = <form className="exec-form" onSubmit={submit} noValidate>
    <fieldset className="exec-sets exec-sets-detailed" disabled={busy}>
      <legend className="visually-hidden">Séries de {item.name}</legend>
      {rows.map((row, rowIndex) => {
        const id = `${panelId}-set-${rowIndex}`
        return <div className={`exec-set-row${row.saved ? ' saved' : ''}${invalid?.row === rowIndex ? ' has-error' : ''}`} key={rowIndex}>
          <div className="exec-set-head">
            <strong>Série {rowIndex + 1}</strong>
            {row.saved
              ? <span className="save-state saved"><CloudCheck size={14} weight="bold" aria-hidden="true" />salva</span>
              : <span className="save-state pending"><CloudSlash size={14} weight="bold" aria-hidden="true" />não salva</span>}
          </div>
          <div className="exec-set-fields">
            <div className="exec-field">
              <span className="exec-field-label" aria-hidden="true">Reps</span>
              <div className="exec-stepper">
                <button type="button" className="exec-step" onClick={() => step(rowIndex, -1)} aria-label={`Menos uma repetição na ${rowIndex + 1}ª série`} disabled={busy || Number(row.reps) <= 1}><Minus size={14} weight="bold" /></button>
                <input id={`${id}-reps`} aria-label={`Série ${rowIndex + 1}`} type="number" inputMode="numeric" min={1} max={500} value={row.reps} onFocus={e => e.currentTarget.select()} onChange={e => update(rowIndex, { reps: e.target.value })} />
                <button type="button" className="exec-step" onClick={() => step(rowIndex, 1)} aria-label={`Mais uma repetição na ${rowIndex + 1}ª série`} disabled={busy || Number(row.reps) >= 500}><Plus size={14} weight="bold" /></button>
              </div>
            </div>
            <div className="exec-field exec-load">
              <span className="exec-field-label" aria-hidden="true">Carga</span>
              <span className="load-input">
                <select id={`${id}-mode`} value={row.mode} onChange={e => update(rowIndex, { mode: e.target.value as LoadMode })} aria-label={`Tipo de carga, ${rowIndex + 1}ª série`}>
                  <option value="weight">Peso</option>
                  <option value="none">Sem carga</option>
                  <option value="unknown">Não informar</option>
                </select>
                {row.mode === 'weight' && <>
                  <input inputMode="decimal" aria-label={`Carga, ${rowIndex + 1}ª série`} placeholder="0" value={row.load} onChange={e => update(rowIndex, { load: e.target.value })} />
                  <select aria-label={`Unidade da carga, ${rowIndex + 1}ª série`} value={row.unit} onChange={e => update(rowIndex, { unit: e.target.value as LoadUnit })}>
                    <option value="KG">kg</option>
                    <option value="LB">lb</option>
                  </select>
                </>}
              </span>
            </div>
            {showMore && <>
              <div className="exec-field exec-small">
                <span className="exec-field-label" aria-hidden="true">RPE</span>
                <input id={`${id}-rpe`} aria-label={`RPE, ${rowIndex + 1}ª série`} inputMode="decimal" placeholder="—" value={row.rpe} onChange={e => update(rowIndex, { rpe: e.target.value })} />
              </div>
              <div className="exec-field exec-small">
                <span className="exec-field-label" aria-hidden="true">RIR</span>
                <input id={`${id}-rir`} aria-label={`RIR, ${rowIndex + 1}ª série`} inputMode="numeric" placeholder="—" value={row.rir} onChange={e => update(rowIndex, { rir: e.target.value })} />
              </div>
            </>}
          </div>
          {!row.saved && !item.done && <button className="button secondary small exec-save-set" type="button" onClick={() => saveRow(rowIndex)} disabled={disabled} aria-busy={savingRow === rowIndex}>
            {savingRow === rowIndex ? <span className="spinner" aria-hidden="true" /> : <Check size={14} weight="bold" />}
            {savingRow === rowIndex ? 'Salvando...' : `Salvar ${rowIndex + 1}ª série`}
          </button>}
          {invalid?.row === rowIndex && <p className="form-error" role="alert">{invalid.text}</p>}
        </div>
      })}
    </fieldset>
    <div className="exec-set-actions">
      <button className="button secondary small" type="button" onClick={removeLast} disabled={disabled || rows.length <= 1} aria-label="Remover última série"><Minus size={15} weight="bold" />Série</button>
      <button className="button secondary small" type="button" onClick={() => setRows(list => [...list, { ...(list.at(-1) ?? prescribedRow), rpe: '', rir: '', saved: false }])} disabled={disabled || rows.length >= MAX_SETS} aria-label="Adicionar série"><Plus size={15} weight="bold" />Série</button>
      <button className="button secondary small" type="button" onClick={() => setShowMore(value => !value)} aria-pressed={showMore}>{showMore ? 'Ocultar RPE/RIR' : 'RPE/RIR'}</button>
    </div>
    {unsaved > 0 && !item.done && <p className="field-hint exec-unsaved">{unsaved === 1 ? '1 série ainda não foi salva no servidor' : `${unsaved} séries ainda não foram salvas no servidor`} (guardadas neste aparelho até você salvar ou concluir).</p>}
    <label htmlFor={`${panelId}-note`}>Observação (opcional)</label>
    <textarea id={`${panelId}-note`} rows={2} maxLength={300} value={note} onChange={event => setNote(event.target.value)} disabled={busy} placeholder="Ex.: senti o joelho na última série" />
    {(invalid?.row === null || error) && <p className="form-error" role="alert">{invalid?.row === null ? invalid.text : error}</p>}
    <div className="exec-form-actions">
      {item.done
        ? <button className="button secondary" type="button" onClick={() => { setEditing(false); setRows(merge(item, null)); setNote(item.note ?? ''); setInvalid(null) }} disabled={busy}>Cancelar</button>
        : <button className="button secondary" type="button" onClick={() => { setEditing(false); setInvalid(null) }} disabled={busy}>Fechar</button>}
      <button className="button exec-submit" type="submit" disabled={disabled} aria-busy={busy}>
        {busy ? <span className="spinner" aria-hidden="true" /> : <Check size={18} weight="bold" />}
        {busy ? 'Salvando...' : item.done ? 'Salvar correção' : asPrescribed ? 'Concluir como prescrito' : 'Registrar exercício'}
      </button>
    </div>
  </form>

  const chip = item.done ? 'Feito' : skipped ? 'Pulado' : current ? 'Agora' : 'Pendente'

  return <li className={`exec-item${item.done ? ' done' : ''}${skipped ? ' skipped' : ''}${open ? ' open' : ''}${current ? ' current' : ''}${justDone ? ' just-done' : ''}`} aria-busy={busy} data-position={item.position}
    onAnimationEnd={event => { if (event.animationName === 'exec-confirm') setJustDone(false) }}>
    <button className="exec-head" type="button" onClick={onToggle} aria-expanded={open} aria-controls={panelId}>
      <span className={`exec-order${item.done ? ' done' : ''}`} aria-hidden="true">{item.done ? <Check size={15} weight="bold" /> : skipped ? <FastForward size={14} weight="bold" /> : index}</span>
      <span className={`category-tile tone-${category.tone}`} aria-hidden="true">{category.icon(18)}</span>
      <span className="exec-title">
        <strong>{item.name}</strong>
        <small>{item.done ? `Feito: ${doneSummary}` : skipped ? 'Pulado nesta sessão' : meta}</small>
      </span>
      <span className={`chip${item.done ? ' chip-done' : current ? ' chip-current' : skipped ? ' chip-archived' : ''}`}>{chip}</span>
      <CaretDown className="exec-caret" size={16} weight="bold" aria-hidden="true" />
    </button>

    {open && <div className="exec-body" id={panelId}>
      <p className="exec-position">Exercício {index} de {total}</p>
      {item.prescribedNotes && <p className="exec-note exec-prescribed-note">Observação do treino: {item.prescribedNotes}</p>}

      {item.done && !editing && <div className="exec-done">
        <ul className="exec-sets-done" aria-label="Séries registradas">
          {(item.sets ?? []).map(set => <li key={set.setNumber}>
            <small>Série {set.setNumber}</small><b>{set.reps}</b>
            <small className="exec-set-load">{setLoadLabel(set)}{set.rpe != null ? ` · RPE ${String(set.rpe).replace('.', ',')}` : ''}{set.rir != null ? ` · RIR ${set.rir}` : ''}</small>
          </li>)}
        </ul>
        <p className="exec-compare">Planejado: {item.prescribedSets} × {item.prescribedReps}{prescribedLoad ? ` · ${prescribedLoad}` : ''} · Feito: {setsLabel(item.performedReps ?? [])}</p>
        {item.note && <p className="exec-note">“{item.note}”</p>}
        {!readOnly && <div className="exec-done-actions">
          <button className="button secondary small" type="button" onClick={() => { setRows(merge(item, null)); setEditing(true) }} disabled={disabled}><PencilSimple size={15} weight="bold" />Corrigir</button>
          <button className="button secondary small" type="button" onClick={onUndo} disabled={disabled}>
            {busy ? <span className="spinner" aria-hidden="true" /> : <ArrowCounterClockwise size={15} weight="bold" />}Desfazer registro
          </button>
        </div>}
        {error && <p className="form-error" role="alert">{error}</p>}
      </div>}

      {skipped && !item.done && <div className="exec-done">
        <p className="exec-compare">Você pulou este exercício. Ele não conta no volume nem nas séries da sessão.</p>
        {!readOnly && <div className="exec-done-actions">
          <button className="button secondary small" type="button" onClick={onUndo} disabled={disabled}><ArrowCounterClockwise size={15} weight="bold" />Registrar mesmo assim</button>
        </div>}
        {error && <p className="form-error" role="alert">{error}</p>}
      </div>}

      {!item.done && !skipped && !readOnly && <>
        <div className="exec-target">
          <span><b>{item.prescribedSets}</b><small>séries</small></span>
          <span aria-hidden="true" className="exec-times">×</span>
          <span><b>{item.prescribedReps}</b><small>reps</small></span>
          {prescribedLoad && <span><b>{prescribedLoad}</b><small>carga</small></span>}
          <span className="exec-rest"><Timer size={14} weight="bold" aria-hidden="true" />{item.prescribedRest != null ? formatRestShort(item.prescribedRest) : 'Livre'}<small>descanso</small></span>
        </div>
        {!editing && <div className="exec-quick">
          {(item.sets?.length ?? 0) > 0 && <p className="field-hint">{item.sets!.length === 1 ? '1 série já salva' : `${item.sets!.length} séries já salvas`} no servidor.</p>}
          {unsaved > 0 && (item.sets?.length ?? 0) > 0 && <p className="field-hint exec-unsaved">Há séries não salvas neste aparelho: abra “ajustar” para revisar.</p>}
          {error && <p className="form-error" role="alert">{error}</p>}
          {invalid && <p className="form-error" role="alert">{invalid.text}</p>}
          <button className="button exec-submit" type="button" onClick={() => submit()} disabled={disabled} aria-busy={busy}>
            {busy ? <span className="spinner" aria-hidden="true" /> : <Check size={18} weight="bold" />}
            {busy ? 'Registrando...' : asPrescribed ? 'Concluir como prescrito' : 'Registrar exercício'}
          </button>
          <div className="exec-quick-secondary">
            <button className="button secondary exec-adjust" type="button" onClick={() => setEditing(true)} disabled={disabled}>
              <PencilSimple size={16} weight="bold" />{(item.sets?.length ?? 0) > 0 || unsaved < rows.length ? 'Séries e cargas' : 'Fiz diferente · ajustar'}
            </button>
            <button className="button secondary" type="button" onClick={onSkip} disabled={disabled}><FastForward size={16} weight="bold" />Pular</button>
          </div>
        </div>}
        {editing && editor}
      </>}

      {item.done && editing && editor}
    </div>}
  </li>
}

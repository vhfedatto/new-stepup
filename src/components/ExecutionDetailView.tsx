import { PencilSimple } from '@phosphor-icons/react'
import { FormEvent, useState } from 'react'
import { ApiError, errorMessage } from '../services/api'
import { formatClock } from '../services/playerClock'
import { correctExecution, CorrectionView, ExecutionDetail } from '../services/history'
import { ExecutionItem, SetView } from '../services/workouts'
import { formatDateTime, formatLoad, formatVolume, plural, setLoadLabel } from '../utils/format'
import { LoadMode, Row, toSetInput } from './ExecutionExercise'
import FormDialog from './FormDialog'
import SubmitButton from './SubmitButton'

type Props = {
  detail: ExecutionDetail
  /** Só o titular corrige; o personal vê em modo leitura. */
  onCorrected?: (detail: ExecutionDetail) => void
}

type Target = { item: ExecutionItem; set: SetView | null }

/** v1.2.x: coluna "Tempo" só quando alguma série do exercício foi cronometrada no player (sessões antigas não têm). */
const timed = (item: ExecutionItem) => (item.sets ?? []).some(set => set.durationSeconds)

function describe(value: Record<string, unknown>) {
  if ('note' in value && Object.keys(value).length === 1) return value.note ? `“${String(value.note)}”` : 'sem observação'
  const reps = value.reps ?? value.performedReps
  const type = value.loadType as string | null | undefined
  const load = type === 'WEIGHT' ? formatLoad(Number(value.loadValue ?? value.load), (value.loadUnit ?? value.unit) as 'KG' | 'LB') : type === 'NONE' ? 'sem carga' : 'carga não informada'
  const extras = [value.rpe != null ? `RPE ${value.rpe}` : null, value.rir != null ? `RIR ${value.rir}` : null].filter(Boolean)
  return [`${reps} reps`, load, ...extras].join(' · ')
}

/**
 * v0.1.2 — detalhe de uma sessão concluída, a partir do SNAPSHOT (o que foi feito naquele dia, não a
 * configuração atual do treino), com as correções auditadas (antes, depois, motivo, autor e data).
 */
export default function ExecutionDetailView({ detail, onCorrected }: Props) {
  const { execution, totals } = detail
  const [target, setTarget] = useState<Target | null>(null)
  const author = execution.origin === 'INDEPENDENT' ? 'Meu treino' : detail.otherProfessional ? 'Prescrito por outro profissional' : `Prescrito${detail.authorName ? ` por ${detail.authorName}` : ''}`

  return <div className="execution-detail">
    <header className="execution-detail-head">
      <p className="hero-eyebrow">{execution.completedAt ? formatDateTime(execution.completedAt) : ''}</p>
      <h1>{execution.workoutName}</h1>
      <span className={`origin-badge ${execution.origin === 'INDEPENDENT' ? 'independent' : 'prescribed'}`}>{author}</span>
      {execution.snapshotBackfilled && <p className="field-hint">Sessão anterior à v0.1.2: nome reconstruído e cargas não registradas na época.</p>}
    </header>
    <dl className="execution-totals">
      <div><dt>Exercícios</dt><dd>{totals.exercisesDone}{totals.exercisesSkipped ? ` (+${totals.exercisesSkipped} pulado${totals.exercisesSkipped > 1 ? 's' : ''})` : ''}</dd></div>
      <div><dt>Séries</dt><dd>{totals.sets}</dd></div>
      <div><dt>Repetições</dt><dd>{totals.reps}</dd></div>
      <div><dt>Volume</dt><dd>{formatVolume(totals.volumeKg)}</dd></div>
    </dl>
    {totals.unknownLoadSets > 0 && <p className="field-hint">{plural(totals.unknownLoadSets, 'série', 'séries')} sem carga informada não entra{totals.unknownLoadSets > 1 ? 'm' : ''} no volume.</p>}

    <ol className="execution-exercises">
      {execution.exercises.map(item => <li key={item.position} className={item.skipped ? 'skipped' : ''}>
        <div className="execution-exercise-head">
          <strong>{item.name}</strong>
          <small>{[item.muscleGroup, `planejado ${item.prescribedSets} × ${item.prescribedReps}${item.prescribedLoad != null ? ` · ${formatLoad(item.prescribedLoad, item.prescribedLoadUnit)}` : ''}`].filter(Boolean).join(' · ')}</small>
        </div>
        {item.skipped && <p className="field-hint">Pulado nesta sessão.</p>}
        {!item.skipped && !item.done && <p className="field-hint">Não registrado.</p>}
        {item.done && <table className="sets-table">
          <thead><tr><th scope="col">Série</th><th scope="col">Reps</th><th scope="col">Carga</th><th scope="col">RPE</th><th scope="col">RIR</th>{timed(item) && <th scope="col">Tempo</th>}{onCorrected && <th scope="col"><span className="visually-hidden">Corrigir</span></th>}</tr></thead>
          <tbody>
            {(item.sets ?? []).map(set => <tr key={set.setNumber}>
              <td>{set.setNumber}</td><td>{set.reps}</td><td>{setLoadLabel(set)}</td>
              <td>{set.rpe ?? '—'}</td><td>{set.rir ?? '—'}</td>
              {timed(item) && <td>{set.durationSeconds ? formatClock(set.durationSeconds * 1000) : '—'}</td>}
              {onCorrected && <td><button type="button" className="icon-button" aria-label={`Corrigir série ${set.setNumber} de ${item.name}`} onClick={() => setTarget({ item, set })}><PencilSimple size={16} /></button></td>}
            </tr>)}
          </tbody>
        </table>}
        {item.note && <p className="exec-note">“{item.note}”</p>}
        {onCorrected && item.done && <button type="button" className="button secondary small" onClick={() => setTarget({ item, set: null })}><PencilSimple size={14} weight="bold" />Corrigir observação</button>}
      </li>)}
    </ol>

    {detail.corrections.length > 0 && <section className="corrections">
      <h2>Correções</h2>
      <ol>
        {detail.corrections.map((c: CorrectionView) => <li key={c.id}>
          <strong>{c.exerciseName}{c.setNumber ? ` · série ${c.setNumber}` : ' · observação'}</strong>
          <span>Antes: {describe(c.previous)}</span>
          <span>Depois: {describe(c.next)}</span>
          <small>Motivo: {c.reason} · {c.correctedByName ?? 'autor'} em {formatDateTime(c.correctedAt)}</small>
        </li>)}
      </ol>
    </section>}

    {target && onCorrected && <CorrectionDialog executionId={execution.id} target={target} onClose={() => setTarget(null)}
      onDone={updated => { setTarget(null); onCorrected(updated) }} />}
  </div>
}

function CorrectionDialog({ executionId, target, onClose, onDone }: { executionId: number; target: Target; onClose: () => void; onDone: (detail: ExecutionDetail) => void }) {
  const set = target.set
  const [row, setRow] = useState<Row>({
    reps: String(set?.reps ?? ''), mode: (set?.loadType === 'WEIGHT' ? 'weight' : set?.loadType === 'NONE' ? 'none' : 'unknown') as LoadMode,
    load: set?.load == null ? '' : String(set.load).replace('.', ','), unit: set?.unit ?? 'KG',
    rpe: set?.rpe == null ? '' : String(set.rpe).replace('.', ','), rir: set?.rir == null ? '' : String(set.rir), saved: false,
  })
  const [note, setNote] = useState(target.item.note ?? '')
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (busy) return
    if (reason.trim().length < 3) { setError('Explique o motivo da correção (mínimo de 3 caracteres).'); return }
    let body
    if (set) {
      const value = toSetInput(row)
      if (typeof value === 'string') { setError(value); return }
      body = { position: target.item.position, setNumber: set.setNumber, set: value, reason: reason.trim() }
    } else {
      body = { position: target.item.position, note: note.trim(), reason: reason.trim() }
    }
    setBusy(true)
    setError('')
    try {
      onDone(await correctExecution(executionId, body))
    } catch (err) {
      const first = err instanceof ApiError ? Object.values(err.fieldErrors ?? {})[0] : undefined
      setError(first ?? errorMessage(err, 'Não foi possível salvar a correção.'))
      setBusy(false)
    }
  }

  return <FormDialog title={set ? `Corrigir série ${set.setNumber} · ${target.item.name}` : `Corrigir observação · ${target.item.name}`}
    description="O valor anterior, o novo, o motivo, você e a data ficam registrados no histórico." onClose={onClose} busy={busy}>
    <form className="dialog-form" onSubmit={submit} noValidate>
      {set ? <>
        <label htmlFor="fix-reps">Repetições</label>
        <input id="fix-reps" inputMode="numeric" value={row.reps} onChange={e => setRow({ ...row, reps: e.target.value })} disabled={busy} />
        <label htmlFor="fix-mode">Carga</label>
        <span className="load-input">
          <select id="fix-mode" value={row.mode} onChange={e => setRow({ ...row, mode: e.target.value as LoadMode })} disabled={busy}>
            <option value="weight">Peso</option><option value="none">Sem carga</option><option value="unknown">Não informar</option>
          </select>
          {row.mode === 'weight' && <>
            <input aria-label="Carga" inputMode="decimal" value={row.load} onChange={e => setRow({ ...row, load: e.target.value })} disabled={busy} />
            <select aria-label="Unidade" value={row.unit} onChange={e => setRow({ ...row, unit: e.target.value as 'KG' | 'LB' })} disabled={busy}><option value="KG">kg</option><option value="LB">lb</option></select>
          </>}
        </span>
        <label htmlFor="fix-rpe">RPE (opcional)</label>
        <input id="fix-rpe" inputMode="decimal" value={row.rpe} onChange={e => setRow({ ...row, rpe: e.target.value })} disabled={busy} />
        <label htmlFor="fix-rir">RIR (opcional)</label>
        <input id="fix-rir" inputMode="numeric" value={row.rir} onChange={e => setRow({ ...row, rir: e.target.value })} disabled={busy} />
      </> : <>
        <label htmlFor="fix-note">Observação</label>
        <textarea id="fix-note" rows={2} maxLength={300} value={note} onChange={e => setNote(e.target.value)} disabled={busy} />
      </>}
      <label htmlFor="fix-reason">Motivo da correção</label>
      <input id="fix-reason" maxLength={300} value={reason} placeholder="Ex.: anotei a carga errada" onChange={e => setReason(e.target.value)} disabled={busy} />
      {error && <p className="form-error" role="alert">{error}</p>}
      <div className="dialog-actions">
        <button className="button secondary" type="button" onClick={onClose} disabled={busy}>Cancelar</button>
        <SubmitButton busy={busy} label="Salvar correção" busyLabel="Salvando..." />
      </div>
    </form>
  </FormDialog>
}

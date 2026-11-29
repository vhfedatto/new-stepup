import { CalendarBlank, ClockCounterClockwise, DotsThree, PencilSimple, Ruler, Scales, Target, Trash, WarningCircle } from '@phosphor-icons/react'
import { FormEvent, ReactNode, useMemo, useRef, useState } from 'react'
import { errorMessage } from '../../services/api'
import { CorrectionInput, GOALS, goalLabel, Measurement, MeasurementOps, Profile, ProfileInput, sameDayConflict, TrainingGoal } from '../../services/profile'
import { formatDate, formatDateTime } from '../../utils/format'
import { ChartPoint, formatNumber, LineChart } from '../charts/Charts'
import { useConfirm } from '../ConfirmDialog'
import FormDialog from '../FormDialog'
import { closeMenuOf } from '../menu'
import SubmitButton from '../SubmitButton'

/** "62,5" ou "62.5" → 62.5; vazio → undefined; inválido → NaN. */
function decimal(value: string) {
  const text = value.trim().replace(',', '.')
  return text ? Number(text) : undefined
}

const toInput = (value: number | null | undefined) => value == null ? '' : String(value).replace('.', ',')

export const today = () => {
  const now = new Date()
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
}

/** Dia local (yyyy-MM-dd) de um instante, para "mesmo dia". */
const localDay = (iso: string) => {
  const d = new Date(iso)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
const time = new Intl.DateTimeFormat('pt-BR', { timeStyle: 'short' })
const formatTime = (iso: string) => time.format(new Date(iso))

/** Idade a partir da data de nascimento (yyyy-MM-dd), no calendário local. */
export function age(birthDate: string) {
  const [y, m, d] = birthDate.split('-').map(Number)
  const now = new Date()
  let years = now.getFullYear() - y
  if (now.getMonth() + 1 < m || (now.getMonth() + 1 === m && now.getDate() < d)) years -= 1
  return years
}

export function formatBirthDate(birthDate: string) {
  const [y, m, d] = birthDate.split('-')
  return `${d}/${m}/${y}`
}

function validateValues(weightKg: number | undefined, heightCm: number | undefined) {
  if (weightKg === undefined && heightCm === undefined) return 'Informe o peso, a altura ou os dois.'
  if (weightKg !== undefined && !(weightKg >= 20 && weightKg <= 400)) return 'Peso entre 20 e 400 kg.'
  if (heightCm !== undefined && !(heightCm >= 50 && heightCm <= 260)) return 'Altura entre 50 e 260 cm.'
  return ''
}

const valuesText = (weightKg: number | null, heightCm: number | null) =>
  [weightKg != null ? `${formatNumber(weightKg)} kg` : null, heightCm != null ? `${formatNumber(heightCm)} cm` : null].filter(Boolean).join(' · ')

/** Data mais recente entre a ficha e as medidas atuais (o que o usuário entende por "última atualização"). */
export function lastUpdate(profile: Profile) {
  return [profile.updatedAt, profile.current.weightMeasuredAt, profile.current.heightMeasuredAt]
    .filter((value): value is string => Boolean(value)).sort().at(-1) ?? null
}

// ---------------------------------------------------------------- resumo da ficha

/**
 * "Minha ficha" (v1.1.1): o que se consulta com frequência — peso e altura atuais (observação válida mais
 * recente de cada tipo), objetivo e última atualização. Formulários ficam atrás das ações (actions).
 */
export function FichaSummary({ profile, actions, footer }: { profile: Profile; actions?: ReactNode; footer?: ReactNode }) {
  const { current } = profile
  const updated = lastUpdate(profile)
  return <div className="ficha-card">
    <dl className="ficha-summary">
      <div><dt><Scales size={16} weight="bold" aria-hidden="true" />Peso atual</dt><dd>{current.weightKg != null ? <>{formatNumber(current.weightKg)}<span className="unit"> kg</span></> : '—'}</dd><small>{current.weightMeasuredAt ? `em ${formatDate(current.weightMeasuredAt)}` : 'sem registro'}</small></div>
      <div><dt><Ruler size={16} weight="bold" aria-hidden="true" />Altura</dt><dd>{current.heightCm != null ? <>{formatNumber(current.heightCm)}<span className="unit"> cm</span></> : '—'}</dd><small>{current.heightMeasuredAt ? `em ${formatDate(current.heightMeasuredAt)}` : 'sem registro'}</small></div>
      <div><dt><Target size={16} weight="bold" aria-hidden="true" />Objetivo</dt><dd className="text">{goalLabel(profile.goal) ?? 'Não informado'}</dd><small>{profile.birthDate ? `${age(profile.birthDate)} anos` : 'idade não informada'}</small></div>
      <div><dt><CalendarBlank size={16} weight="bold" aria-hidden="true" />Última atualização</dt><dd className="text">{updated ? formatDate(updated) : '—'}</dd><small>{updated ? formatTime(updated) : 'ficha vazia'}</small></div>
    </dl>
    {footer}
    {actions && <div className="ficha-actions">{actions}</div>}
  </div>
}

/** Última medida e última alteração da ficha, com autoria (dados da API; nada é inferido). */
export function FichaStatus({ profile, measurements, ownerId, ownerLabel = 'pelo aluno' }: { profile: Profile; measurements: Measurement[]; ownerId: number | null; ownerLabel?: string }) {
  const last = measurements.find(item => !item.discarded)
  return <p className="ficha-status">
    {last
      ? <>Última medida em <b>{formatDate(last.measuredAt)}</b>, registrada {authorOf(last, ownerId, ownerLabel)}.</>
      : <>Nenhuma medida registrada ainda.</>}
    {profile.updatedAt && <> Ficha alterada em {formatDateTime(profile.updatedAt)}{profile.updatedByName ? ` por ${profile.updatedByName}` : ''}.</>}
  </p>
}

// ---------------------------------------------------------------- edição de objetivo e nascimento

/** Objetivo e data de nascimento (PUT substitui os dois; vazio limpa). Usado pela visão do personal. */
export function FichaEditDialog({ profile, onSave, onClose }: { profile: Profile; onSave: (data: ProfileInput) => Promise<void>; onClose: () => void }) {
  const [goal, setGoal] = useState(profile.goal ?? '')
  const [birthDate, setBirthDate] = useState(profile.birthDate ?? '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const dirty = goal !== (profile.goal ?? '') || birthDate !== (profile.birthDate ?? '')

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (busy) return
    if (birthDate && birthDate >= today()) { setError('A data de nascimento deve estar no passado.'); return }
    setBusy(true)
    setError('')
    try {
      await onSave({ goal: (goal || null) as TrainingGoal | null, birthDate: birthDate || null })
      onClose()
    } catch (err) {
      setError(errorMessage(err, 'Não foi possível salvar a ficha.'))
      setBusy(false)
    }
  }

  return <FormDialog title="Editar ficha" onClose={onClose} busy={busy}
    description={profile.updatedAt ? `Atualizada em ${formatDateTime(profile.updatedAt)}${profile.updatedByName ? ` por ${profile.updatedByName}` : ''}.` : undefined}>
    <form className="dialog-form" onSubmit={submit} noValidate>
      <GoalAndBirthFields idPrefix="ficha" goal={goal} birthDate={birthDate} onGoal={setGoal} onBirthDate={setBirthDate} disabled={busy} />
      {error && <p className="form-error" role="alert">{error}</p>}
      <div className="dialog-actions">
        <button className="button secondary" type="button" onClick={onClose} disabled={busy}>Cancelar</button>
        <SubmitButton busy={busy} label="Salvar" busyLabel="Salvando..." disabled={!dirty} />
      </div>
    </form>
  </FormDialog>
}

export function GoalAndBirthFields({ idPrefix, goal, birthDate, onGoal, onBirthDate, disabled }: { idPrefix: string; goal: string; birthDate: string; onGoal: (value: string) => void; onBirthDate: (value: string) => void; disabled: boolean }) {
  return <div className="form-row-2">
    <div className="field">
      <label htmlFor={`${idPrefix}-goal`}>Objetivo</label>
      <select id={`${idPrefix}-goal`} value={goal} onChange={event => onGoal(event.target.value)} disabled={disabled}>
        <option value="">Não informado</option>
        {GOALS.map(item => <option key={item.value} value={item.value}>{item.label}</option>)}
      </select>
    </div>
    <div className="field">
      <label htmlFor={`${idPrefix}-birth`}>Data de nascimento</label>
      <input id={`${idPrefix}-birth`} type="date" max={today()} value={birthDate} onChange={event => onBirthDate(event.target.value)} disabled={disabled} />
    </div>
  </div>
}

// ---------------------------------------------------------------- registrar / corrigir medida

type Draft = { weightKg?: number; heightCm?: number; measuredAt?: string }

type DialogState =
  | { kind: 'register'; draft?: Draft }
  | { kind: 'correct'; measurement: Measurement; proposed?: CorrectionInput }
  | { kind: 'same-day'; existing: Measurement[]; input: Draft }

/**
 * v1.1.1 — REGISTRAR cria nova observação; CORRIGIR altera a observação escolhida (mesmo id e data, valor
 * anterior na auditoria). Se o backend avisar que já existe medida do mesmo tipo no dia (409), o usuário
 * escolhe: corrigir a existente (erro de digitação) ou registrar outra medição (ex.: segunda pesagem).
 * A chave de idempotência nasce na primeira tentativa e só é trocada depois do sucesso.
 */
export function MeasurementDialog({ initial, ops, onDone, onClose }: { initial: { kind: 'register' } | { kind: 'correct'; measurement: Measurement }; ops: MeasurementOps; onDone: (message: string) => Promise<void> | void; onClose: () => void }) {
  const [state, setState] = useState<DialogState>(initial)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const key = useRef<string | null>(null)

  async function finish(message: string) {
    await onDone(message)
    onClose()
  }

  async function register(input: Draft, allowSameDay: boolean) {
    key.current ??= crypto.randomUUID()
    setBusy(true)
    setError('')
    try {
      await ops.add({ ...input, allowSameDay: allowSameDay || undefined }, key.current)
      key.current = null
      await finish(allowSameDay ? 'Nova medição registrada no mesmo dia.' : 'Medida registrada.')
    } catch (err) {
      const existing = sameDayConflict(err)
      if (existing) setState({ kind: 'same-day', existing, input })
      else setError(errorMessage(err, 'Não foi possível registrar a medida. Tente novamente.'))
      setBusy(false)
    }
  }

  async function correct(measurement: Measurement, values: CorrectionInput) {
    setBusy(true)
    setError('')
    try {
      await ops.correct(measurement.id, values)
      await finish('Medida corrigida. O valor anterior ficou no histórico de alterações.')
    } catch (err) {
      setError(errorMessage(err, 'Não foi possível corrigir a medida. Tente novamente.'))
      setBusy(false)
    }
  }

  if (state.kind === 'same-day') {
    const { existing, input } = state
    const kinds = [input.weightKg !== undefined ? 'peso' : null, input.heightCm !== undefined ? 'altura' : null].filter(Boolean).join(' e ')
    return <FormDialog title="Já existe medida neste dia" onClose={onClose} busy={busy}
      description={<>Você está registrando {kinds} ({valuesText(input.weightKg ?? null, input.heightCm ?? null)}), mas este dia já tem {existing.length === 1 ? 'um registro' : `${existing.length} registros`} do mesmo tipo. Se foi erro de digitação, corrija o registro existente: assim o gráfico não mostra uma evolução que não aconteceu.</>}>
      <ul className="same-day-list">
        {existing.map(item => <li key={item.id}>
          <span><b>{valuesText(item.weightKg, item.heightCm)}</b><small>{formatDate(item.measuredAt)} às {formatTime(item.measuredAt)}{item.recordedByName ? ` · por ${item.recordedByName}` : ''}</small></span>
          <button className="button" type="button" disabled={busy} onClick={() => setState({
            kind: 'correct', measurement: item,
            // Só os tipos informados agora substituem; o outro valor da observação é mantido.
            proposed: { weightKg: input.weightKg ?? item.weightKg, heightCm: input.heightCm ?? item.heightCm },
          })}><PencilSimple size={17} />Corrigir este registro</button>
        </li>)}
      </ul>
      {error && <p className="form-error" role="alert">{error}</p>}
      <div className="dialog-actions">
        <button className="button secondary" type="button" onClick={() => setState({ kind: 'register', draft: input })} disabled={busy}>Voltar</button>
        <button className="button secondary" type="button" onClick={() => register(input, true)} disabled={busy} aria-busy={busy}>
          {busy && <span className="spinner" aria-hidden="true" />}É outra medição, registrar
        </button>
      </div>
    </FormDialog>
  }

  if (state.kind === 'correct') {
    return <CorrectionForm measurement={state.measurement} proposed={state.proposed} busy={busy} error={error}
      onCancel={onClose} onSubmit={values => correct(state.measurement, values)} />
  }

  return <RegisterForm draft={state.draft} busy={busy} error={error} onCancel={onClose} onSubmit={input => register(input, false)} onEdited={() => { key.current = null }} />
}

/** draft: valores de volta do aviso de mesmo dia ("Voltar"), para o usuário não digitar de novo. */
function RegisterForm({ draft, busy, error, onCancel, onSubmit, onEdited }: { draft?: Draft; busy: boolean; error: string; onCancel: () => void; onSubmit: (input: Draft) => void; onEdited: () => void }) {
  const [weight, setWeight] = useState(toInput(draft?.weightKg))
  const [height, setHeight] = useState(toInput(draft?.heightCm))
  const [date, setDate] = useState(draft?.measuredAt ? localDay(draft.measuredAt) : today())
  const [localError, setLocalError] = useState('')

  function change(setter: (value: string) => void, value: string) {
    setter(value)
    setLocalError('')
    onEdited() // mudou o conteúdo: é outra intenção, outra chave
  }

  function submit(event: FormEvent) {
    event.preventDefault()
    if (busy) return
    const weightKg = decimal(weight)
    const heightCm = decimal(height)
    const problem = validateValues(weightKg, heightCm) || (!date || date > today() ? 'A data da medição não pode estar no futuro.' : '')
    if (problem) { setLocalError(problem); return }
    // Hoje = agora (horário real); dia anterior = meio-dia local daquele dia.
    onSubmit({ weightKg, heightCm, measuredAt: date === today() ? undefined : new Date(`${date}T12:00:00`).toISOString() })
  }

  return <FormDialog title="Registrar medida" onClose={onCancel} busy={busy} description="Cada registro é uma nova observação no histórico. Para consertar um valor digitado errado, use Corrigir no histórico.">
    <form className="dialog-form" onSubmit={submit} noValidate>
      <div className="form-row-2">
        <div className="field">
          <label htmlFor="measure-weight">Peso (kg)</label>
          <input id="measure-weight" inputMode="decimal" placeholder="Ex.: 68,5" value={weight} onChange={event => change(setWeight, event.target.value)} disabled={busy} autoFocus />
        </div>
        <div className="field">
          <label htmlFor="measure-height">Altura (cm)</label>
          <input id="measure-height" inputMode="decimal" placeholder="Ex.: 170" value={height} onChange={event => change(setHeight, event.target.value)} disabled={busy} />
        </div>
      </div>
      <div className="field">
        <label htmlFor="measure-date">Data da medida</label>
        <input id="measure-date" type="date" max={today()} value={date} onChange={event => change(setDate, event.target.value)} disabled={busy} />
      </div>
      {(localError || error) && <p className="form-error" role="alert">{localError || error}</p>}
      <div className="dialog-actions">
        <button className="button secondary" type="button" onClick={onCancel} disabled={busy}>Cancelar</button>
        <SubmitButton busy={busy} label="Registrar medida" busyLabel="Registrando..." />
      </div>
    </form>
  </FormDialog>
}

function CorrectionForm({ measurement, proposed, busy, error, onCancel, onSubmit }: { measurement: Measurement; proposed?: CorrectionInput; busy: boolean; error: string; onCancel: () => void; onSubmit: (values: CorrectionInput) => void }) {
  const [weight, setWeight] = useState(toInput(proposed ? proposed.weightKg : measurement.weightKg))
  const [height, setHeight] = useState(toInput(proposed ? proposed.heightCm : measurement.heightCm))
  const [localError, setLocalError] = useState('')
  const weightKg = decimal(weight)
  const heightCm = decimal(height)
  const unchanged = (weightKg ?? null) === measurement.weightKg && (heightCm ?? null) === measurement.heightCm

  function submit(event: FormEvent) {
    event.preventDefault()
    if (busy) return
    const problem = validateValues(weightKg, heightCm)
    if (problem) { setLocalError(problem); return }
    onSubmit({ weightKg: weightKg ?? null, heightCm: heightCm ?? null })
  }

  return <FormDialog title="Corrigir medida" onClose={onCancel} busy={busy}
    description={<>Registro de <b>{formatDate(measurement.measuredAt)} às {formatTime(measurement.measuredAt)}</b>: {valuesText(measurement.weightKg, measurement.heightCm)}. A data não muda e o valor anterior fica guardado no histórico de alterações.</>}>
    <form className="dialog-form" onSubmit={submit} noValidate>
      <div className="form-row-2">
        <div className="field">
          <label htmlFor="correct-weight">Peso (kg)</label>
          <input id="correct-weight" inputMode="decimal" placeholder="Sem peso" value={weight} onChange={event => { setWeight(event.target.value); setLocalError('') }} disabled={busy} autoFocus />
        </div>
        <div className="field">
          <label htmlFor="correct-height">Altura (cm)</label>
          <input id="correct-height" inputMode="decimal" placeholder="Sem altura" value={height} onChange={event => { setHeight(event.target.value); setLocalError('') }} disabled={busy} />
        </div>
      </div>
      {(localError || error) && <p className="form-error" role="alert">{localError || error}</p>}
      <div className="dialog-actions">
        <button className="button secondary" type="button" onClick={onCancel} disabled={busy}>Cancelar</button>
        <SubmitButton busy={busy} label="Salvar correção" busyLabel="Salvando..." disabled={unchanged} />
      </div>
    </form>
  </FormDialog>
}

// ---------------------------------------------------------------- histórico

const authorOf = (item: Measurement, ownerId: number | null, ownerLabel: string) =>
  item.recordedById === ownerId ? ownerLabel : `por ${item.recordedByName ?? 'personal'}`

/** Diferença neutra em relação à observação VÁLIDA anterior do mesmo tipo; sem avaliação. */
function delta(value: number, before: number | undefined, unit: string) {
  if (before === undefined) return null
  const diff = Math.round((value - before) * 10) / 10
  if (diff === 0) return 'igual à anterior'
  return `${diff > 0 ? '+' : '−'}${formatNumber(Math.abs(diff))} ${unit} vs. anterior`
}

function revisionText(revision: Measurement['revisions'][number]) {
  const who = revision.revisedByName ? ` por ${revision.revisedByName}` : ''
  const when = formatDateTime(revision.revisedAt)
  if (revision.action === 'DISCARDED') return `Descartada${who} em ${when} (era ${valuesText(revision.previousWeightKg, revision.previousHeightCm)}).`
  return `Corrigida${who} em ${when}: ${valuesText(revision.previousWeightKg, revision.previousHeightCm)} → ${valuesText(revision.newWeightKg, revision.newHeightCm)}.`
}

/**
 * Histórico (mais recente primeiro) com autoria e auditoria (v1.1.1): correções mostram o valor anterior;
 * descartadas ficam visíveis, mas fora do valor atual e dos gráficos. Registros antigos com mais de uma
 * observação do mesmo tipo no dia são SINALIZADOS para revisão — nunca corrigidos automaticamente.
 */
export function MeasurementHistory({ items, ownerId, ownerLabel = 'pelo aluno', ops, onChanged }: { items: Measurement[]; ownerId: number | null; ownerLabel?: string; ops?: MeasurementOps; onChanged?: (message: string) => Promise<void> | void }) {
  const [all, setAll] = useState(false)
  const [editing, setEditing] = useState<Measurement | null>(null)
  const [busyId, setBusyId] = useState<number | null>(null)
  const [error, setError] = useState('')
  const [confirm, confirmDialog] = useConfirm()

  // Observações válidas com outra do mesmo tipo no mesmo dia local (possível duplicidade a revisar).
  const sameDayIds = useMemo(() => {
    const groups = new Map<string, number[]>()
    for (const item of items) {
      if (item.discarded) continue
      for (const kind of ['w', 'h'] as const) {
        if ((kind === 'w' ? item.weightKg : item.heightCm) == null) continue
        const key = `${kind}:${localDay(item.measuredAt)}`
        groups.set(key, [...(groups.get(key) ?? []), item.id])
      }
    }
    return new Set([...groups.values()].filter(ids => ids.length > 1).flat())
  }, [items])

  if (items.length === 0) return <div className="side-empty"><Scales size={22} weight="duotone" aria-hidden="true" /><p>Nenhuma medida registrada ainda.</p></div>
  const visible = all ? items : items.slice(0, 6)
  const previousOf = (index: number, kind: 'weightKg' | 'heightCm') => items.slice(index + 1).find(item => !item.discarded && item[kind] != null)?.[kind] ?? undefined

  async function discard(item: Measurement, trigger: HTMLElement) {
    closeMenuOf(trigger)
    if (!ops || busyId) return
    const ok = await confirm({
      title: 'Descartar esta medida?',
      message: `${valuesText(item.weightKg, item.heightCm)} em ${formatDate(item.measuredAt)} às ${formatTime(item.measuredAt)}. Ela continua no histórico, marcada como descartada, mas deixa de contar no valor atual e nos gráficos. Use para registros duplicados ou feitos por engano.`,
      confirmLabel: 'Descartar', tone: 'danger',
    })
    if (!ok) return
    setBusyId(item.id)
    setError('')
    try {
      await ops.discard(item.id)
      await onChanged?.('Medida descartada. Ela continua no histórico, fora do valor atual e dos gráficos.')
    } catch (err) {
      setError(errorMessage(err, 'Não foi possível descartar a medida.'))
    } finally {
      setBusyId(null)
    }
  }

  return <>
    {error && <p className="form-error" role="alert">{error}</p>}
    <ul className="measure-list">
      {visible.map((item, index) => {
        const weightDelta = !item.discarded && item.weightKg != null ? delta(item.weightKg, previousOf(index, 'weightKg'), 'kg') : null
        const heightDelta = !item.discarded && item.heightCm != null ? delta(item.heightCm, previousOf(index, 'heightCm'), 'cm') : null
        const flagged = sameDayIds.has(item.id)
        return <li key={item.id} className={`${item.discarded ? 'is-discarded' : ''}${flagged ? ' is-flagged' : ''}`.trim() || undefined} aria-busy={busyId === item.id}>
          <span className="measure-date">{formatDate(item.measuredAt)}<small>{formatTime(item.measuredAt)}</small></span>
          <span className="measure-values">
            {item.weightKg != null && <b>{formatNumber(item.weightKg)} kg</b>}
            {item.heightCm != null && <b>{formatNumber(item.heightCm)} cm</b>}
            {item.discarded && <span className="chip chip-muted">Descartada</span>}
            {!item.discarded && item.revisionCount > 0 && <span className="chip">Corrigida</span>}
            {(weightDelta || heightDelta) && <small className="measure-delta">{[weightDelta, heightDelta].filter(Boolean).join(' · ')}</small>}
            {flagged && <small className="measure-flag"><WarningCircle size={13} weight="bold" aria-hidden="true" />Mais de um registro deste tipo no dia. Se foi engano, corrija ou descarte.</small>}
            {item.revisions.length > 0 && <details className="measure-audit">
              <summary><ClockCounterClockwise size={13} weight="bold" aria-hidden="true" />Histórico de alterações ({item.revisions.length})</summary>
              <ol>{item.revisions.map((revision, i) => <li key={i}>{revisionText(revision)}</li>)}</ol>
            </details>}
          </span>
          <span className="measure-side">
            <small className="measure-author">{authorOf(item, ownerId, ownerLabel)}</small>
            {ops && !item.discarded && <details className="student-menu measure-menu">
              <summary aria-label={`Ações da medida de ${formatDate(item.measuredAt)}`}>{busyId === item.id ? <span className="spinner" aria-hidden="true" /> : <DotsThree size={20} weight="bold" />}</summary>
              <div className="student-menu-popover">
                <button type="button" className="menu-neutral" onClick={event => { closeMenuOf(event.currentTarget); setEditing(item) }}><PencilSimple size={17} />Corrigir</button>
                <button type="button" onClick={event => discard(item, event.currentTarget)}><Trash size={17} />Descartar</button>
              </div>
            </details>}
          </span>
        </li>
      })}
    </ul>
    {items.length > 6 && <button className="button secondary session-more" type="button" onClick={() => setAll(value => !value)}>{all ? 'Mostrar menos' : `Ver todas (${items.length})`}</button>}
    {editing && ops && <MeasurementDialog initial={{ kind: 'correct', measurement: editing }} ops={ops} onClose={() => setEditing(null)} onDone={message => onChanged?.(message)} />}
    {confirmDialog}
  </>
}

/** Evolução do peso a partir das observações VÁLIDAS (correções já refletidas, descartadas fora). */
export function WeightTrend({ items, footer }: { items: Measurement[]; footer?: ReactNode }) {
  const points = useMemo<ChartPoint[]>(() => items
    .filter(item => !item.discarded && item.weightKg != null)
    .slice()
    .reverse()
    .map(item => ({ key: String(item.id), label: formatDate(item.measuredAt), value: item.weightKg as number, detail: formatDateTime(item.measuredAt) })), [items])
  if (points.length < 2) return null
  return <div className="weight-trend">
    <LineChart label="Evolução do peso" points={points} unit="kg" categoryLabel="Data" height={160} formatValue={value => `${formatNumber(value)} kg`} />
    {footer}
  </div>
}


import { Ruler, Scales, UserCircle } from '@phosphor-icons/react'
import { FormEvent, useEffect, useRef, useState } from 'react'
import { errorMessage } from '../../services/api'
import { GOALS, goalLabel, Measurement, MeasurementInput, Profile, ProfileInput, TrainingGoal } from '../../services/profile'
import { formatDate, formatDateTime } from '../../utils/format'
import { formatNumber } from '../charts/Charts'
import SubmitButton from '../SubmitButton'

/** "62,5" ou "62.5" → 62.5; vazio → undefined; inválido → NaN. */
function decimal(value: string) {
  const text = value.trim().replace(',', '.')
  return text ? Number(text) : undefined
}

const today = () => {
  const now = new Date()
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
}

/** Idade a partir da data de nascimento (yyyy-MM-dd), no calendário local. */
function age(birthDate: string) {
  const [y, m, d] = birthDate.split('-').map(Number)
  const now = new Date()
  let years = now.getFullYear() - y
  if (now.getMonth() + 1 < m || (now.getMonth() + 1 === m && now.getDate() < d)) years -= 1
  return years
}

/** Resumo da ficha: objetivo, idade e medidas atuais (a medida mais recente de cada tipo). */
export function ProfileSummary({ profile }: { profile: Profile }) {
  const { current } = profile
  return <dl className="ficha-summary">
    <div><dt><UserCircle size={16} weight="bold" aria-hidden="true" />Objetivo</dt><dd>{goalLabel(profile.goal) ?? 'Não informado'}</dd></div>
    <div><dt><UserCircle size={16} weight="bold" aria-hidden="true" />Idade</dt><dd>{profile.birthDate ? `${age(profile.birthDate)} anos` : 'Não informada'}</dd></div>
    <div><dt><Scales size={16} weight="bold" aria-hidden="true" />Peso atual</dt><dd>{current.weightKg != null ? `${formatNumber(current.weightKg)} kg` : '—'}</dd>{current.weightMeasuredAt && <small>em {formatDate(current.weightMeasuredAt)}</small>}</div>
    <div><dt><Ruler size={16} weight="bold" aria-hidden="true" />Altura</dt><dd>{current.heightCm != null ? `${formatNumber(current.heightCm)} cm` : '—'}</dd>{current.heightMeasuredAt && <small>em {formatDate(current.heightMeasuredAt)}</small>}</div>
  </dl>
}

/** Edição de objetivo e data de nascimento (PUT substitui os dois; vazio limpa). */
export function ProfileForm({ profile, onSave, idPrefix }: { profile: Profile; onSave: (data: ProfileInput) => Promise<void>; idPrefix: string }) {
  const [goal, setGoal] = useState(profile.goal ?? '')
  const [birthDate, setBirthDate] = useState(profile.birthDate ?? '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [saved, setSaved] = useState(false)

  useEffect(() => { setGoal(profile.goal ?? ''); setBirthDate(profile.birthDate ?? '') }, [profile])
  const dirty = goal !== (profile.goal ?? '') || birthDate !== (profile.birthDate ?? '')

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (busy) return
    if (birthDate && birthDate >= today()) { setError('A data de nascimento deve estar no passado.'); return }
    setBusy(true)
    setError('')
    setSaved(false)
    try {
      await onSave({ goal: (goal || null) as TrainingGoal | null, birthDate: birthDate || null })
      setSaved(true)
    } catch (err) {
      setError(errorMessage(err, 'Não foi possível salvar a ficha.'))
    } finally {
      setBusy(false)
    }
  }

  return <form className="ficha-form" onSubmit={submit} noValidate>
    <div className="form-row-2">
      <div>
        <label htmlFor={`${idPrefix}-goal`}>Objetivo</label>
        <select id={`${idPrefix}-goal`} value={goal} onChange={event => { setGoal(event.target.value); setSaved(false) }} disabled={busy}>
          <option value="">Não informado</option>
          {GOALS.map(item => <option key={item.value} value={item.value}>{item.label}</option>)}
        </select>
      </div>
      <div>
        <label htmlFor={`${idPrefix}-birth`}>Data de nascimento</label>
        <input id={`${idPrefix}-birth`} type="date" max={today()} value={birthDate} onChange={event => { setBirthDate(event.target.value); setSaved(false) }} disabled={busy} />
      </div>
    </div>
    {error && <p className="form-error" role="alert">{error}</p>}
    <div className="ficha-form-foot">
      <small className="field-hint">{saved ? 'Ficha salva.' : profile.updatedAt ? `Atualizada em ${formatDateTime(profile.updatedAt)}${profile.updatedByName ? ` por ${profile.updatedByName}` : ''}.` : 'Ainda não preenchida.'}</small>
      <SubmitButton busy={busy} label="Salvar ficha" busyLabel="Salvando..." disabled={!dirty} className="secondary" />
    </div>
  </form>
}

/**
 * Nova medição. A chave de idempotência nasce na primeira tentativa e só é trocada depois do sucesso:
 * duplo clique ou "tentar novamente" após falha de rede não duplicam a medida.
 */
export function MeasurementForm({ onSubmit, idPrefix }: { onSubmit: (data: MeasurementInput, key: string) => Promise<void>; idPrefix: string }) {
  const [weight, setWeight] = useState('')
  const [height, setHeight] = useState('')
  const [date, setDate] = useState(today())
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [done, setDone] = useState('')
  const key = useRef<string | null>(null)

  function change(setter: (value: string) => void, value: string) {
    setter(value)
    setDone('')
    // Mudou o conteúdo: é outra medição, outra chave.
    key.current = null
  }

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (busy) return
    const weightKg = decimal(weight)
    const heightCm = decimal(height)
    if (weightKg === undefined && heightCm === undefined) { setError('Informe o peso, a altura ou os dois.'); return }
    if (weightKg !== undefined && !(weightKg >= 20 && weightKg <= 400)) { setError('Peso entre 20 e 400 kg.'); return }
    if (heightCm !== undefined && !(heightCm >= 50 && heightCm <= 260)) { setError('Altura entre 50 e 260 cm.'); return }
    if (!date || date > today()) { setError('A data da medição não pode estar no futuro.'); return }
    key.current ??= crypto.randomUUID()
    setBusy(true)
    setError('')
    try {
      // Hoje = agora (horário real); dia anterior = meio-dia local daquele dia.
      const measuredAt = date === today() ? undefined : new Date(`${date}T12:00:00`).toISOString()
      await onSubmit({ weightKg, heightCm, measuredAt }, key.current)
      key.current = null
      setWeight('')
      setHeight('')
      setDate(today())
      setDone('Medida registrada.')
    } catch (err) {
      setError(errorMessage(err, 'Não foi possível registrar a medida. Tente novamente.'))
    } finally {
      setBusy(false)
    }
  }

  return <form className="measure-form" onSubmit={submit} noValidate>
    <div className="form-row-3">
      <div>
        <label htmlFor={`${idPrefix}-weight`}>Peso (kg)</label>
        <input id={`${idPrefix}-weight`} inputMode="decimal" placeholder="Ex.: 68,5" value={weight} onChange={event => change(setWeight, event.target.value)} disabled={busy} />
      </div>
      <div>
        <label htmlFor={`${idPrefix}-height`}>Altura (cm)</label>
        <input id={`${idPrefix}-height`} inputMode="decimal" placeholder="Ex.: 170" value={height} onChange={event => change(setHeight, event.target.value)} disabled={busy} />
      </div>
      <div>
        <label htmlFor={`${idPrefix}-date`}>Data da medida</label>
        <input id={`${idPrefix}-date`} type="date" max={today()} value={date} onChange={event => change(setDate, event.target.value)} disabled={busy} />
      </div>
    </div>
    {error && <p className="form-error" role="alert">{error}</p>}
    <div className="ficha-form-foot">
      <small className="field-hint" aria-live="polite">{done || 'Cada registro entra no histórico; nada é sobrescrito.'}</small>
      <SubmitButton busy={busy} label="Registrar medida" busyLabel="Registrando..." />
    </div>
  </form>
}

const authorOf = (item: Measurement, ownerId: number | null, ownerLabel: string) =>
  item.recordedById === ownerId ? ownerLabel : `por ${item.recordedByName ?? 'personal'}`

/** Diferença neutra em relação à medida anterior do mesmo tipo ("+0,5 kg", "−1 kg"); sem avaliação. */
function delta(value: number, before: number | undefined, unit: string) {
  if (before === undefined) return null
  const diff = Math.round((value - before) * 10) / 10
  if (diff === 0) return `igual à anterior`
  return `${diff > 0 ? '+' : '−'}${formatNumber(Math.abs(diff))} ${unit} vs. anterior`
}

/**
 * Situação da ficha (v0.1.9): quando foi a última medida e quem registrou, e a última alteração de
 * objetivo/nascimento. Dados da API; nada é inferido.
 */
export function FichaStatus({ profile, measurements, ownerId, ownerLabel = 'pelo aluno' }: { profile: Profile; measurements: Measurement[]; ownerId: number | null; ownerLabel?: string }) {
  const last = measurements[0]
  return <p className="ficha-status">
    {last
      ? <>Última medida em <b>{formatDate(last.measuredAt)}</b>, registrada {authorOf(last, ownerId, ownerLabel)}.</>
      : <>Nenhuma medida registrada ainda.</>}
    {profile.updatedAt && <> Ficha alterada em {formatDateTime(profile.updatedAt)}{profile.updatedByName ? ` por ${profile.updatedByName}` : ''}.</>}
  </p>
}

/** Histórico (mais recente primeiro) com autoria: o aluno sempre sabe quem registrou cada medida. */
export function MeasurementHistory({ items, ownerId, ownerLabel = 'pelo aluno' }: { items: Measurement[]; ownerId: number | null; ownerLabel?: string }) {
  const [all, setAll] = useState(false)
  if (items.length === 0) return <div className="side-empty"><Scales size={22} weight="duotone" aria-hidden="true" /><p>Nenhuma medida registrada ainda.</p></div>
  const visible = all ? items : items.slice(0, 6)
  // Medida anterior (mais antiga) do mesmo tipo, para a diferença neutra.
  const previousOf = (index: number, kind: 'weightKg' | 'heightCm') => items.slice(index + 1).find(item => item[kind] != null)?.[kind] ?? undefined
  return <>
    <ul className="measure-list">
      {visible.map((item, index) => {
        const weightDelta = item.weightKg != null ? delta(item.weightKg, previousOf(index, 'weightKg'), 'kg') : null
        const heightDelta = item.heightCm != null ? delta(item.heightCm, previousOf(index, 'heightCm'), 'cm') : null
        return <li key={item.id}>
          <span className="measure-date">{formatDate(item.measuredAt)}</span>
          <span className="measure-values">
            {item.weightKg != null && <b>{formatNumber(item.weightKg)} kg</b>}
            {item.heightCm != null && <b>{formatNumber(item.heightCm)} cm</b>}
            {(weightDelta || heightDelta) && <small className="measure-delta">{[weightDelta, heightDelta].filter(Boolean).join(' · ')}</small>}
          </span>
          <small className="measure-author">{authorOf(item, ownerId, ownerLabel)}</small>
        </li>
      })}
    </ul>
    {items.length > 6 && <button className="button secondary session-more" type="button" onClick={() => setAll(value => !value)}>{all ? 'Mostrar menos' : `Ver todas (${items.length})`}</button>}
  </>
}

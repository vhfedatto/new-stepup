import { Barbell, CalendarCheck, ChartLineUp, CheckCircle, ClockCounterClockwise, LockSimple, Scales } from '@phosphor-icons/react'
import { useEffect, useMemo, useState } from 'react'
import { errorMessage } from '../services/api'
import { Evolution, EvolutionRange } from '../services/evolution'
import { formatDate, formatDateTime, plural } from '../utils/format'
import { timeAgo } from '../utils/visual'
import { BarChart, ChartPoint, formatNumber, LineChart } from './charts/Charts'
import SectionHeader from './SectionHeader'
import Segmented from './Segmented'
import StateMessage from './StateMessage'

const RANGES: { value: EvolutionRange; label: string }[] = [
  { value: '30d', label: '30 dias' },
  { value: '90d', label: '90 dias' },
  { value: 'all', label: 'Tudo' },
]

const dayMonth = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit' })
const monthYear = new Intl.DateTimeFormat('pt-BR', { month: 'short', year: '2-digit' })

/** "2026-11-23" (data local, sem fuso) → Date no fuso do navegador, sem deslocar o dia. */
function localDate(value: string) {
  const [y, m, d] = value.split('-').map(Number)
  return new Date(y, m - 1, d ?? 1)
}

const dayTime = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })

/** Rótulo por data; se dois registros caem no mesmo dia, mostra também a hora para não repetir o rótulo. */
function labelByDate(instants: string[]) {
  const days = instants.map(value => formatDate(value))
  const repeated = new Set(days.filter((day, index) => days.indexOf(day) !== index))
  return instants.map((value, index) => repeated.has(days[index]) ? dayTime.format(new Date(value)) : days[index])
}

type Props = {
  /** Busca os dados do período (aluno: /me/evolution; personal: /students/{id}/evolution). */
  load: (range: EvolutionRange) => Promise<Evolution>
  /** Quem está vendo: muda só os textos dos estados vazios. */
  viewer: 'student' | 'personal'
}

/**
 * Evolução (v0.1.8): frequência, peso e desempenho por exercício, sempre de registros reais.
 * Sem registro = estado vazio explicando como o dado aparece; nada é estimado ou inventado.
 */
export default function EvolutionView({ load, viewer }: Props) {
  const [range, setRange] = useState<EvolutionRange>('90d')
  const [data, setData] = useState<Evolution | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [reloadKey, setReloadKey] = useState(0)
  const [granularity, setGranularity] = useState<'week' | 'month'>('week')
  const [exerciseId, setExerciseId] = useState<number | null>(null)

  useEffect(() => {
    let active = true
    setLoading(true)
    setError('')
    load(range)
      .then(result => { if (active) setData(result) })
      .catch(err => { if (active) setError(errorMessage(err, 'Não foi possível carregar a evolução.')) })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [load, range, reloadKey])

  const frequency = useMemo<ChartPoint[]>(() => {
    if (!data) return []
    return granularity === 'week'
      ? data.weekly.map(w => {
          const start = localDate(w.weekStart)
          const end = new Date(start); end.setDate(start.getDate() + 6)
          return { key: w.weekStart, label: dayMonth.format(start), value: w.count, detail: `semana de ${dayMonth.format(start)} a ${dayMonth.format(end)}` }
        })
      : data.monthly.map(m => {
          const label = monthYear.format(localDate(m.month))
          return { key: m.month, label, value: m.count, detail: label }
        })
  }, [data, granularity])

  const weight = useMemo<ChartPoint[]>(() => {
    const series = data?.measurements?.weight ?? []
    const labels = labelByDate(series.map(point => point.measuredAt))
    return series.map((point, index) => ({ key: point.measuredAt, label: labels[index], value: point.weightKg }))
  }, [data])

  const exercise = data?.exercises.find(e => e.exerciseId === exerciseId) ?? data?.exercises[0]
  const exercisePoints = useMemo<ChartPoint[]>(() => {
    const series = exercise?.points ?? []
    const labels = labelByDate(series.map(point => point.completedAt))
    return series.map((point, index) => ({
    key: point.completedAt,
    label: labels[index],
    value: point.totalReps,
    detail: `${point.reps.join(' · ')} reps (prescrito ${point.prescribedSets}×${point.prescribedReps})`,
    }))
  }, [exercise])

  const controls = <Segmented label="Período" options={RANGES} value={range} onChange={setRange} />

  if (error) return <div className="evolution">{controls}<StateMessage kind="error" text={error} onRetry={() => setReloadKey(key => key + 1)} /></div>
  if (!data) return <div className="evolution">{controls}<StateMessage kind="loading" text="Carregando evolução..." rows={2} /></div>

  const { summary } = data
  const nothingYet = summary.totalCompletedSessions === 0
  const periodLabel = range === 'all' ? 'desde o início' : `nos últimos ${range === '30d' ? 30 : 90} dias`
  const frequencyEmpty = frequency.every(point => point.value === 0)

  return <div className={`evolution${loading ? ' is-refreshing' : ''}`} aria-busy={loading}>
    {controls}

    <dl className="evo-stats">
      <div><dt><CheckCircle size={16} weight="bold" aria-hidden="true" />Treinos concluídos</dt><dd>{summary.completedSessions}</dd><small>{periodLabel}</small></div>
      <div><dt><Barbell size={16} weight="bold" aria-hidden="true" />Exercícios registrados</dt><dd>{summary.exercisesPerformed}</dd><small>{plural(summary.detailedSessions, 'treino detalhado', 'treinos detalhados')}</small></div>
      <div><dt><ClockCounterClockwise size={16} weight="bold" aria-hidden="true" />Último treino</dt><dd className="small">{summary.lastCompletedAt ? timeAgo(summary.lastCompletedAt) : '—'}</dd><small>{summary.lastCompletedAt ? formatDate(summary.lastCompletedAt) : 'nenhum ainda'}</small></div>
      {data.measurementsAccess !== 'NONE' && <div><dt><Scales size={16} weight="bold" aria-hidden="true" />Peso atual</dt><dd>{data.measurements?.currentWeightKg != null ? <>{formatNumber(data.measurements.currentWeightKg)}<span className="unit"> kg</span></> : '—'}</dd><small>{data.measurements?.weightMeasuredAt ? `medido em ${formatDate(data.measurements.weightMeasuredAt)}` : 'sem medida'}</small></div>}
    </dl>

    <section className="evo-card">
      <SectionHeader title="Frequência" action={<Segmented label="Agrupar por" options={[{ value: 'week', label: 'Semanal' }, { value: 'month', label: 'Mensal' }]} value={granularity} onChange={setGranularity} />} />
      {frequencyEmpty
        ? <div className="side-empty"><CalendarCheck size={22} weight="duotone" aria-hidden="true" /><p>{nothingYet
            ? (viewer === 'student' ? 'Conclua seu primeiro treino para ver a frequência aqui.' : 'O aluno ainda não concluiu nenhum treino.')
            : `Nenhum treino concluído ${periodLabel}.`}</p></div>
        : <>
            <p className="evo-caption">Treinos concluídos por {granularity === 'week' ? 'semana (início na segunda)' : 'mês'}</p>
            <BarChart label={`Treinos concluídos por ${granularity === 'week' ? 'semana' : 'mês'}`} points={frequency} unit="treinos" formatValue={value => plural(value, 'treino')} categoryLabel={granularity === 'week' ? 'Semana' : 'Mês'} />
          </>}
    </section>

    <section className="evo-card">
      <SectionHeader title="Peso corporal" />
      {data.measurementsAccess === 'NONE'
        ? <div className="side-empty"><LockSimple size={22} weight="duotone" aria-hidden="true" /><p>O aluno não liberou a visualização das medidas para você.</p></div>
        : weight.length === 0
          ? <div className="side-empty"><Scales size={22} weight="duotone" aria-hidden="true" /><p>{range === 'all' ? 'Nenhuma medida de peso registrada ainda.' : `Nenhuma medida de peso ${periodLabel}.`} {viewer === 'student' ? 'Registre em Perfil › Medidas.' : ''}</p></div>
          : <>
              <p className="evo-caption">Peso em kg · {plural(weight.length, 'medida')}</p>
              <LineChart label="Peso corporal em quilos ao longo do tempo" points={weight} unit="kg" categoryLabel="Data" />
            </>}
    </section>

    <section className="evo-card">
      <SectionHeader title="Desempenho por exercício" />
      {!exercise
        ? <div className="side-empty"><ChartLineUp size={22} weight="duotone" aria-hidden="true" /><p>{viewer === 'student'
            ? 'Registre os exercícios durante o treino (Iniciar treino) para acompanhar suas repetições aqui.'
            : 'Aparece quando o aluno registrar os exercícios durante o treino. Conclusões antigas não têm esse detalhe.'}</p></div>
        : <>
            <label className="evo-select-label" htmlFor="evo-exercise">Exercício</label>
            <select id="evo-exercise" value={exercise.exerciseId} onChange={event => setExerciseId(Number(event.target.value))}>
              {data.exercises.map(item => <option key={item.exerciseId} value={item.exerciseId}>{item.name}</option>)}
            </select>
            <p className="evo-caption">Total de repetições feitas por treino · {plural(exercise.points.length, 'registro')}</p>
            <LineChart label={`Total de repetições de ${exercise.name} por treino`} points={exercisePoints} unit="reps" categoryLabel="Data" integer />
          </>}
    </section>

    <section className="evo-card">
      <SectionHeader title="Treinos recentes" />
      {data.recentSessions.length === 0
        ? <div className="side-empty"><ClockCounterClockwise size={22} weight="duotone" aria-hidden="true" /><p>Nenhum treino concluído {periodLabel}.</p></div>
        : <ol className="timeline">
            {data.recentSessions.map(session => <li key={session.sessionId}>
              <span className="timeline-dot" aria-hidden="true"><CheckCircle size={14} weight="fill" /></span>
              <span className="timeline-copy">
                <strong>{session.workoutName}</strong>
                <small>{formatDateTime(session.completedAt)} · {session.detailed ? `${session.exercisesDone} de ${session.exercisesTotal} exercícios registrados` : 'concluído sem detalhe por exercício'}</small>
              </span>
            </li>)}
          </ol>}
    </section>
  </div>
}

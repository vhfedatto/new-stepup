import { Barbell, CalendarBlank, CalendarCheck, ChartLineUp, CheckCircle, ClockCounterClockwise, LockSimple, Scales, StackSimple } from '@phosphor-icons/react'
import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { errorMessage } from '../services/api'
import { Evolution, EvolutionRange } from '../services/evolution'
import { formatDate, formatDateTime, formatLoad, formatVolume, plural } from '../utils/format'
import { timeAgo } from '../utils/visual'
import { BarChart, ChartPoint, formatNumber, LineChart } from './charts/Charts'
import { setsLabel } from './ExecutionExercise'
import SearchField, { matches } from './SearchField'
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

/** Diferença neutra: "+2", "−0,8", "0" (sem juízo de valor, sem cor de "bom/ruim"). */
const signed = (value: number) => value > 0 ? `+${formatNumber(value)}` : value < 0 ? `−${formatNumber(Math.abs(value))}` : '0'

type Props = {
  /** Busca os dados do período (aluno: /me/evolution; personal: /students/{id}/evolution). */
  load: (range: EvolutionRange) => Promise<Evolution>
  /** Quem está vendo: muda só os textos dos estados vazios. */
  viewer: 'student' | 'personal'
  /** v0.1.2: link do detalhe de uma sessão detalhada (aluno). */
  sessionHref?: (executionId: number) => string
}

type ExerciseMetric = 'reps' | 'load' | 'volume'

/**
 * Evolução (v0.1.8; refinada na v0.1.9): frequência, peso e desempenho por exercício, sempre de registros reais.
 * Sem registro = estado vazio explicando como o dado aparece; nada é estimado ou inventado.
 * Gráfico só com 2+ pontos; comparações são diferenças simples entre dois registros, sem interpretação.
 */
export default function EvolutionView({ load, viewer, sessionHref }: Props) {
  const [range, setRange] = useState<EvolutionRange>('90d')
  const [data, setData] = useState<Evolution | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [reloadKey, setReloadKey] = useState(0)
  const [granularity, setGranularity] = useState<'week' | 'month'>('week')
  const [frequencyMetric, setFrequencyMetric] = useState<'count' | 'volume'>('count')
  const [metric, setMetric] = useState<ExerciseMetric>('reps')
  const [exerciseId, setExerciseId] = useState<number | null>(null)
  const [exerciseQuery, setExerciseQuery] = useState('')
  const [showAllHistory, setShowAllHistory] = useState(false)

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
    // Volume: semanas/meses sem carga registrada ficam em 0 no gráfico de barras, mas o rótulo diz "sem carga registrada".
    const value = (count: number, volume: number | null | undefined) => frequencyMetric === 'volume' ? Math.round(volume ?? 0) : count
    const suffix = (volume: number | null | undefined) => frequencyMetric === 'volume' && volume == null ? ' · sem carga registrada' : ''
    return granularity === 'week'
      ? data.weekly.map(w => {
          const start = localDate(w.weekStart)
          const end = new Date(start); end.setDate(start.getDate() + 6)
          return { key: w.weekStart, label: dayMonth.format(start), value: value(w.count, w.volumeKg), detail: `semana de ${dayMonth.format(start)} a ${dayMonth.format(end)}${suffix(w.volumeKg)}` }
        })
      : data.monthly.map(m => {
          const label = monthYear.format(localDate(m.month))
          return { key: m.month, label, value: value(m.count, m.volumeKg), detail: `${label}${suffix(m.volumeKg)}` }
        })
  }, [data, granularity, frequencyMetric])

  const weight = useMemo<ChartPoint[]>(() => {
    const series = data?.measurements?.weight ?? []
    const labels = labelByDate(series.map(point => point.measuredAt))
    return series.map((point, index) => ({ key: point.measuredAt, label: labels[index], value: point.weightKg }))
  }, [data])

  const filteredExercises = (data?.exercises ?? []).filter(item => matches(exerciseQuery, item.name, item.muscleGroup))
  const exercise = filteredExercises.find(e => e.exerciseId === exerciseId) ?? filteredExercises[0]
  const exercisePoints = useMemo<ChartPoint[]>(() => {
    // Carga/volume: só sessões com carga registrada entram (sessão sem carga não vira zero).
    const series = (exercise?.points ?? []).filter(point => metric === 'reps' || (metric === 'load' ? point.maxLoadKg != null : point.volumeKg != null))
    const labels = labelByDate(series.map(point => point.completedAt))
    return series.map((point, index) => ({
      key: point.completedAt,
      label: labels[index],
      value: metric === 'reps' ? point.totalReps : metric === 'load' ? point.maxLoadKg! : Math.round(point.volumeKg!),
      detail: metric === 'reps' ? `${point.reps.join(' · ')} reps (prescrito ${point.prescribedSets}×${point.prescribedReps})`
        : metric === 'load' ? `maior carga da sessão (em kg)` : `volume da sessão (Σ carga × reps, em kg)`,
    }))
  }, [exercise, metric])

  const controls = <Segmented label="Período" options={RANGES} value={range} onChange={value => { setRange(value); setShowAllHistory(false) }} />

  if (error) return <div className="evolution">{controls}<StateMessage kind="error" text={error} onRetry={() => setReloadKey(key => key + 1)} /></div>
  if (!data) return <div className="evolution">{controls}<StateMessage kind="loading" text="Carregando evolução..." rows={2} /></div>

  const { summary } = data
  const nothingYet = summary.totalCompletedSessions === 0
  const periodLabel = range === 'all' ? 'desde o início' : `nos últimos ${range === '30d' ? 30 : 90} dias`
  const frequencyEmpty = data.weekly.every(week => week.count === 0) && data.monthly.every(month => month.count === 0)
  const anyVolume = data.weekly.some(week => week.volumeKg != null) || data.monthly.some(month => month.volumeKg != null)
  const exerciseHasLoad = (exercise?.points ?? []).some(point => point.maxLoadKg != null)
  // Frequência recente, com definição explícita: semanas (seg–dom) do período com ao menos 1 conclusão.
  const activeWeeks = data.weekly.filter(week => week.count > 0).length

  const weightSeries = data.measurements?.weight ?? []
  const firstWeight = weightSeries[0]
  const lastWeight = weightSeries.at(-1)
  const weightDelta = firstWeight && lastWeight && weightSeries.length >= 2 ? lastWeight.weightKg - firstWeight.weightKg : null

  const history = exercise?.points ?? []
  const latest = history.at(-1)
  const previous = history.length >= 2 ? history[history.length - 2] : undefined
  const repsDelta = latest && previous ? latest.totalReps - previous.totalReps : null
  const historyNewestFirst = [...history].reverse()
  const visibleHistory = showAllHistory ? historyNewestFirst : historyNewestFirst.slice(0, 5)

  return <div className={`evolution${loading ? ' is-refreshing' : ''}`} aria-busy={loading}>
    {controls}
    {viewer === 'personal' && data.trainingScope === 'OWN_PRESCRIPTIONS' && <p className="notice-inline"><LockSimple size={15} weight="bold" aria-hidden="true" /> Mostrando só os treinos que você prescreveu. O aluno não compartilhou o restante das métricas de treino.</p>}

    <dl className="evo-stats">
      <div><dt><CheckCircle size={16} weight="bold" aria-hidden="true" />Treinos concluídos</dt><dd>{summary.completedSessions}</dd><small>{periodLabel}</small></div>
      <div><dt><Barbell size={16} weight="bold" aria-hidden="true" />Exercícios registrados</dt><dd>{summary.exercisesPerformed}</dd><small>{plural(summary.detailedSessions, 'treino detalhado', 'treinos detalhados')}</small></div>
      {summary.trainingDays !== undefined && <div><dt><CalendarBlank size={16} weight="bold" aria-hidden="true" />Dias de treino</dt><dd>{summary.trainingDays}</dd><small>{periodLabel}</small></div>}
      {summary.totalSets !== undefined && <div><dt><StackSimple size={16} weight="bold" aria-hidden="true" />Séries</dt><dd>{summary.totalSets}</dd><small>{summary.totalReps ?? 0} repetições</small></div>}
      {summary.volumeKg !== undefined && <div><dt><Barbell size={16} weight="bold" aria-hidden="true" />Volume</dt><dd className={summary.volumeKg == null ? 'small' : ''}>{formatVolume(summary.volumeKg)}</dd><small>{summary.volumeKg == null ? 'nenhuma carga registrada' : `${plural(summary.weightedSets ?? 0, 'série com carga', 'séries com carga')}`}</small></div>}
      <div><dt><ClockCounterClockwise size={16} weight="bold" aria-hidden="true" />Último treino</dt><dd className="small">{summary.lastCompletedAt ? timeAgo(summary.lastCompletedAt) : '—'}</dd><small>{summary.lastCompletedAt ? formatDate(summary.lastCompletedAt) : 'nenhum ainda'}</small></div>
      {data.measurementsAccess !== 'NONE' && <div><dt><Scales size={16} weight="bold" aria-hidden="true" />Peso atual</dt><dd>{data.measurements?.currentWeightKg != null ? <>{formatNumber(data.measurements.currentWeightKg)}<span className="unit"> kg</span></> : '—'}</dd><small>{data.measurements?.weightMeasuredAt ? `medido em ${formatDate(data.measurements.weightMeasuredAt)}` : 'sem medida'}</small></div>}
    </dl>

    <section className="evo-card">
      <SectionHeader title={frequencyMetric === 'volume' ? 'Volume' : 'Frequência'} action={<Segmented label="Agrupar por" options={[{ value: 'week', label: 'Semanal' }, { value: 'month', label: 'Mensal' }]} value={granularity} onChange={setGranularity} />} />
      {anyVolume && <Segmented label="Métrica" options={[{ value: 'count', label: 'Treinos' }, { value: 'volume', label: 'Volume (kg)' }]} value={frequencyMetric} onChange={setFrequencyMetric} />}
      {frequencyEmpty
        ? <div className="side-empty"><CalendarCheck size={22} weight="duotone" aria-hidden="true" /><p>{nothingYet
            ? (viewer === 'student' ? 'Conclua seu primeiro treino para ver a frequência aqui.' : 'O aluno ainda não concluiu nenhum treino.')
            : `Nenhum treino concluído ${periodLabel}.`}</p></div>
        : <>
            <p className="evo-highlight"><b>{activeWeeks}</b> de {plural(data.weekly.length, 'semana')} com treino concluído {periodLabel}</p>
            {frequency.length >= 2
              ? <>
                  <p className="evo-caption">{frequencyMetric === 'volume' ? 'Volume (Σ carga × repetições das séries com carga registrada, em kg)' : 'Treinos concluídos'} por {granularity === 'week' ? 'semana (início na segunda)' : 'mês'} · toque numa barra para ver o valor</p>
                  {frequencyMetric === 'volume'
                    ? <BarChart label={`Volume em kg por ${granularity === 'week' ? 'semana' : 'mês'}`} points={frequency} unit="kg" formatValue={value => `${formatNumber(value)} kg`} categoryLabel={granularity === 'week' ? 'Semana' : 'Mês'} />
                    : <BarChart label={`Treinos concluídos por ${granularity === 'week' ? 'semana' : 'mês'}`} points={frequency} unit="treinos" formatValue={value => plural(value, 'treino')} categoryLabel={granularity === 'week' ? 'Semana' : 'Mês'} />}
                </>
              : <p className="evo-caption">{plural(frequency[0]?.value ?? 0, 'treino')} {granularity === 'week' ? `na ${frequency[0]?.detail ?? 'semana'}` : `em ${frequency[0]?.detail ?? 'um mês'}`}. O gráfico aparece quando o período tiver mais de {granularity === 'week' ? 'uma semana' : 'um mês'}.</p>}
          </>}
    </section>

    <section className="evo-card">
      <SectionHeader title="Peso corporal" />
      {data.measurementsAccess === 'NONE'
        ? <div className="side-empty"><LockSimple size={22} weight="duotone" aria-hidden="true" /><p>O aluno não liberou a visualização das medidas para você.</p></div>
        : weight.length === 0
          ? <div className="side-empty"><Scales size={22} weight="duotone" aria-hidden="true" /><p>{range === 'all' ? 'Nenhuma medida de peso registrada ainda.' : `Nenhuma medida de peso ${periodLabel}.`} {viewer === 'student' ? 'Registre em Perfil › Medidas.' : ''}</p></div>
          : weight.length === 1
            ? <p className="evo-highlight">Uma medida {periodLabel}: <b>{formatNumber(weightSeries[0].weightKg)} kg</b> em {formatDate(weightSeries[0].measuredAt)}. O gráfico e a comparação aparecem a partir da segunda medida.</p>
            : <>
                {firstWeight && lastWeight && weightDelta !== null && <dl className="evo-compare">
                  <div><dt>Primeira do período</dt><dd>{formatNumber(firstWeight.weightKg)} kg</dd><small>{formatDate(firstWeight.measuredAt)}</small></div>
                  <div><dt>Mais recente</dt><dd>{formatNumber(lastWeight.weightKg)} kg</dd><small>{formatDate(lastWeight.measuredAt)}</small></div>
                  <div><dt>Diferença</dt><dd>{signed(weightDelta)} kg</dd><small>entre as duas</small></div>
                </dl>}
                <p className="evo-caption">Peso em kg · {plural(weight.length, 'medida')}</p>
                <LineChart label="Peso corporal em quilos ao longo do tempo" points={weight} unit="kg" categoryLabel="Data" />
              </>}
    </section>

    <section className="evo-card">
      <SectionHeader title="Desempenho por exercício" />
      {data.exercises.length === 0
        ? <div className="side-empty"><ChartLineUp size={22} weight="duotone" aria-hidden="true" /><p>{viewer === 'student'
            ? 'Registre os exercícios durante o treino (Iniciar treino) para acompanhar suas repetições aqui.'
            : 'Aparece quando o aluno registrar os exercícios durante o treino. Conclusões antigas não têm esse detalhe.'}</p></div>
        : <>
            {data.exercises.length > 6 && <SearchField value={exerciseQuery} onChange={value => { setExerciseQuery(value); setShowAllHistory(false) }} label="Buscar exercício" placeholder="Buscar exercício ou grupo" />}
            {!exercise
              ? <p className="inline-state">Nenhum exercício registrado encontrado para “{exerciseQuery}”.</p>
              : <>
                  <label className="evo-select-label" htmlFor="evo-exercise">Exercício</label>
                  <select id="evo-exercise" value={exercise.exerciseId} onChange={event => { setExerciseId(Number(event.target.value)); setShowAllHistory(false) }}>
                    {filteredExercises.map(item => <option key={item.exerciseId} value={item.exerciseId}>{item.name}{item.muscleGroup ? ` · ${item.muscleGroup}` : ''}</option>)}
                  </select>

                  {latest && <dl className="evo-compare" aria-label={`Comparação de ${exercise.name}`}>
                    {previous && <div><dt>Sessão anterior</dt><dd>{setsLabel(previous.reps)}</dd><small>{formatDate(previous.completedAt)} · {previous.totalReps} reps</small></div>}
                    <div><dt>{previous ? 'Sessão mais recente' : 'Único registro'}</dt><dd>{setsLabel(latest.reps)}</dd><small>{formatDate(latest.completedAt)} · {latest.totalReps} reps</small></div>
                    {repsDelta !== null && <div><dt>Diferença</dt><dd>{signed(repsDelta)} reps</dd><small>no total da sessão</small></div>}
                  </dl>}
                  {exercise.maxLoad
                    ? <p className="evo-highlight">Maior carga {periodLabel}: <b>{formatLoad(exercise.maxLoad.load, exercise.maxLoad.unit)}</b>{exercise.maxLoad.unit === 'LB' ? ` (${formatNumber(exercise.maxLoad.loadKg)} kg)` : ''} × {exercise.maxLoad.reps} reps em {formatDate(exercise.maxLoad.completedAt)}</p>
                    : <p className="evo-caption">Nenhuma carga registrada para este exercício {periodLabel} (séries sem carga ou com carga não informada).</p>}
                  <p className="evo-caption">Prescrito na sessão mais recente: {latest ? `${latest.prescribedSets} × ${latest.prescribedReps}` : '—'}.</p>
                  {exerciseHasLoad && <Segmented label="Métrica por sessão" options={[{ value: 'reps', label: 'Repetições' }, { value: 'load', label: 'Carga máx.' }, { value: 'volume', label: 'Volume' }]} value={metric} onChange={setMetric} />}

                  {exercisePoints.length >= 2
                    ? <LineChart label={metric === 'reps' ? `Total de repetições de ${exercise.name} por treino` : metric === 'load' ? `Maior carga de ${exercise.name} por treino, em kg` : `Volume de ${exercise.name} por treino, em kg`}
                        points={exercisePoints} unit={metric === 'reps' ? 'reps' : 'kg'} categoryLabel="Data" integer={metric !== 'load'} />
                    : <p className="evo-caption">O gráfico aparece a partir do segundo registro {metric === 'reps' ? 'deste exercício' : 'com carga deste exercício'} {periodLabel}.</p>}

                  <div className="evo-history">
                    <h3>Histórico de sessões <small>({history.length})</small></h3>
                    <ol>
                      {visibleHistory.map(point => <li key={point.completedAt}>
                        <span className="measure-date">{formatDate(point.completedAt)}</span>
                        <b>{setsLabel(point.reps)}</b>
                        <small>{point.totalReps} reps{point.maxLoadKg != null ? ` · máx. ${formatNumber(point.maxLoadKg)} kg` : ''} · prescrito {point.prescribedSets} × {point.prescribedReps}</small>
                      </li>)}
                    </ol>
                    {history.length > 5 && <button className="button secondary small" type="button" onClick={() => setShowAllHistory(value => !value)}>{showAllHistory ? 'Mostrar menos' : `Ver todas (${history.length})`}</button>}
                  </div>
                </>}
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
                <strong>{sessionHref && session.executionId ? <Link to={sessionHref(session.executionId)}>{session.workoutName}</Link> : session.workoutName}</strong>
                <small>{formatDateTime(session.completedAt)} · {session.detailed ? `${session.exercisesDone} de ${session.exercisesTotal} exercícios registrados` : 'concluído sem detalhe por exercício'}</small>
              </span>
            </li>)}
          </ol>}
    </section>
  </div>
}

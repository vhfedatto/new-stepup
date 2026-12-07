import { CalendarBlank, ChartLineUp, CheckCircle, ClipboardText, Info, LockSimple, PencilSimple, Play, Plus, Scales } from '@phosphor-icons/react'
import { ReactNode, useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useLocation, useParams, useSearchParams } from 'react-router-dom'
import BackLink, { useBackTarget } from '../components/BackLink'
import SharedAnamnesisPanel from '../components/anamnesis/SharedAnamnesisPanel'
import EvolutionView from '../components/EvolutionView'
import HistoryView from '../components/HistoryView'
import SharedIndependentWorkouts from '../components/students/SharedIndependentWorkouts'
import FeedbackBanner, { Feedback, useRouteFeedback } from '../components/FeedbackBanner'
import { FichaEditDialog, FichaStatus, FichaSummary, MeasurementDialog, MeasurementHistory, WeightTrend } from '../components/profile/ProfileParts'
import Segmented from '../components/Segmented'
import SectionHeader from '../components/SectionHeader'
import StateMessage from '../components/StateMessage'
import StudentAvatar from '../components/StudentAvatar'
import WorkoutSummaryList from '../components/WorkoutSummaryList'
import { getStudentAnamnesis } from '../services/anamnesis'
import { errorMessage } from '../services/api'
import { Evolution, EvolutionRange, getStudentEvolution } from '../services/evolution'
import { getStudentHistory, HistoryFilter } from '../services/history'
import { getStudentProfile, listStudentMeasurements, Measurement, PersonalProfile, studentMeasurementOps, updateStudentProfile } from '../services/profile'
import { getStudentById, Student } from '../services/students'
import { listStudentWorkouts, RECENT_DAYS, withoutRecentCompletion, WorkoutSummary } from '../services/workouts'
import { formatDate, formatDateTime, plural } from '../utils/format'
import { timeAgo } from '../utils/visual'
import { formatNumber } from '../components/charts/Charts'

type Tab = 'overview' | 'workouts' | 'history' | 'evolution' | 'ficha' | 'anamnese'
const TABS: { value: Tab; label: string }[] = [
  { value: 'overview', label: 'Visão geral' },
  { value: 'workouts', label: 'Treinos' },
  { value: 'history', label: 'Histórico' },
  { value: 'evolution', label: 'Evolução' },
  { value: 'ficha', label: 'Ficha' },
  { value: 'anamnese', label: 'Anamnese' },
]


type Attention = { key: string; icon: ReactNode; title: string; text: string; to?: string; tab?: Tab }

/**
 * Visão geral (v0.1.9): pontos de atenção INFORMATIVOS, calculados só de registros reais (treinos deste
 * personal com o aluno, evolução e ficha conforme a permissão). Não interpretam motivos: ausência de
 * conclusão não é tratada como falta de disciplina nem como problema de saúde.
 */
function OverviewPanel({ student, workouts, onTab }: { student: Student; workouts: WorkoutSummary[]; onTab: (tab: Tab) => void }) {
  const linkId = String(student.id)
  const [evolution, setEvolution] = useState<Evolution | null>(null)
  const [profile, setProfile] = useState<PersonalProfile | null>(null)
  const [error, setError] = useState('')
  const [reloadKey, setReloadKey] = useState(0)

  useEffect(() => {
    let active = true
    setError('')
    Promise.all([getStudentEvolution(linkId, 'all'), getStudentProfile(linkId)])
      .then(([evo, prof]) => { if (active) { setEvolution(evo); setProfile(prof) } })
      .catch(err => { if (active) setError(errorMessage(err, 'Não foi possível carregar a visão geral.')) })
    return () => { active = false }
  }, [linkId, reloadKey])

  if (error) return <StateMessage kind="error" text={error} onRetry={() => setReloadKey(key => key + 1)} />
  if (!evolution || !profile) return <StateMessage kind="loading" text="Carregando visão geral..." rows={2} />

  const { summary } = evolution
  const items: Attention[] = []
  for (const w of workouts) {
    if (!w.inProgress) continue
    items.push({
      key: `run-${w.id}`, icon: <Play size={18} weight="fill" />, title: `Treino em andamento: ${w.name}`,
      text: `${w.inProgress.doneCount} de ${plural(w.inProgress.total, 'exercício')} registrados · iniciado em ${formatDateTime(w.inProgress.startedAt)}`,
      to: `/workouts/${w.id}`,
    })
  }
  if (workouts.length === 0) items.push({ key: 'no-workout', icon: <ClipboardText size={18} weight="duotone" />, title: 'Nenhum treino ativo', text: 'Crie um treino para o aluno começar a registrar.' })
  if (!summary.lastCompletedAt) {
    if (workouts.length > 0) items.push({ key: 'never', icon: <CalendarBlank size={18} weight="duotone" />, title: 'Nenhum treino concluído ainda', text: 'Ainda não há conclusões nos treinos que você atribuiu.' })
  } else if (withoutRecentCompletion(summary.lastCompletedAt)) {
    items.push({ key: 'quiet', icon: <CalendarBlank size={18} weight="duotone" />, title: `Sem conclusões nos últimos ${RECENT_DAYS} dias`, text: `Última conclusão em ${formatDate(summary.lastCompletedAt)} (${timeAgo(summary.lastCompletedAt)}).`, tab: 'evolution' })
  }
  if (!profile.canViewMeasurements || !profile.profile) {
    items.push({ key: 'locked', icon: <LockSimple size={18} weight="duotone" />, title: 'Medidas não liberadas', text: 'O aluno decide quem vê a ficha, em Meu perfil › Profissionais.' })
  } else if (profile.profile.current.weightKg == null && profile.profile.current.heightCm == null) {
    items.push({ key: 'no-measure', icon: <Scales size={18} weight="duotone" />, title: 'Ficha sem medidas', text: profile.canEditMeasurements ? 'Você pode registrar a primeira medida na seção Ficha.' : 'O aluno ainda não registrou peso ou altura.', tab: 'ficha' })
  }
  if (summary.detailedSessions < 2) {
    items.push({ key: 'history', icon: <ChartLineUp size={18} weight="duotone" />, title: 'Histórico insuficiente para comparação', text: `${plural(summary.detailedSessions, 'treino registrado', 'treinos registrados')} por exercício; a comparação entre sessões aparece a partir de 2.` })
  }

  const current = profile.profile?.current
  const fromHere = { from: `/students/${student.id}`, fromLabel: 'Perfil do aluno' }
  return <>
    <dl className="evo-stats overview-stats">
      <div><dt><CheckCircle size={16} weight="bold" aria-hidden="true" />Treinos concluídos</dt><dd>{summary.totalCompletedSessions}</dd><small>com você, desde o início</small></div>
      <div><dt><CalendarBlank size={16} weight="bold" aria-hidden="true" />Último treino</dt><dd className="small">{summary.lastCompletedAt ? timeAgo(summary.lastCompletedAt) : '—'}</dd><small>{summary.lastCompletedAt ? formatDate(summary.lastCompletedAt) : 'nenhum ainda'}</small></div>
      <div><dt><ChartLineUp size={16} weight="bold" aria-hidden="true" />Treinos detalhados</dt><dd>{summary.detailedSessions}</dd><small>{plural(summary.exercisesPerformed, 'exercício registrado', 'exercícios registrados')}</small></div>
      <div><dt><Scales size={16} weight="bold" aria-hidden="true" />Peso atual</dt><dd>{current?.weightKg != null ? <>{formatNumber(current.weightKg)}<span className="unit"> kg</span></> : '—'}</dd><small>{!profile.canViewMeasurements ? 'sem permissão' : current?.weightMeasuredAt ? `medido em ${formatDate(current.weightMeasuredAt)}` : 'sem medida'}</small></div>
    </dl>

    <section className="evo-card" aria-labelledby="attention-title">
      <div className="section-header"><h2 id="attention-title">Pontos de atenção</h2></div>
      {items.length === 0
        ? <div className="side-empty"><CheckCircle size={22} weight="duotone" aria-hidden="true" /><p>Nenhum ponto de atenção nos dados disponíveis.</p></div>
        : <ul className="attention-list">
            {items.map(item => {
              const body = <><span className="attention-icon" aria-hidden="true">{item.icon}</span><span className="attention-copy"><strong>{item.title}</strong><small>{item.text}</small></span></>
              const tab = item.tab
              return <li key={item.key}>
                {item.to ? <Link className="attention-item" to={item.to} state={fromHere}>{body}</Link>
                  : tab ? <button className="attention-item" type="button" onClick={() => onTab(tab)}>{body}</button>
                  : <div className="attention-item">{body}</div>}
              </li>
            })}
          </ul>}
      <p className="field-hint attention-hint"><Info size={14} weight="bold" aria-hidden="true" /> Indicadores informativos, só a partir dos registros no StepUp. A ausência de registro não indica o motivo.</p>
    </section>

    <section className="evo-card">
      <SectionHeader title="Últimas conclusões" action={<button className="section-link" type="button" onClick={() => onTab('evolution')}>Ver evolução</button>} />
      {evolution.recentSessions.length === 0
        ? <div className="side-empty"><CalendarBlank size={22} weight="duotone" aria-hidden="true" /><p>Nenhum treino concluído ainda.</p></div>
        : <ol className="timeline">
            {evolution.recentSessions.slice(0, 3).map(session => <li key={session.sessionId}>
              <span className="timeline-dot" aria-hidden="true"><CheckCircle size={14} weight="fill" /></span>
              <span className="timeline-copy">
                <strong>{session.workoutName}</strong>
                <small>{formatDateTime(session.completedAt)} · {session.detailed ? `${session.exercisesDone} de ${session.exercisesTotal} exercícios registrados` : 'concluído sem detalhe por exercício'}</small>
              </span>
            </li>)}
          </ol>}
    </section>
  </>
}

/**
 * Ficha do aluno pela ótica do personal (v0.1.8; v1.1.1 reorganizada). Tudo passa pelas permissões do vínculo,
 * decididas pelo aluno e conferidas no backend: sem "ver", a API não devolve medidas; sem "editar", recusa
 * registrar, corrigir e descartar. É o PERFIL DO ALUNO acompanhado — não o "Meu perfil" (rotas e estado separados).
 */
function FichaPanel({ linkId }: { linkId: string }) {
  const [data, setData] = useState<PersonalProfile | null>(null)
  const [measurements, setMeasurements] = useState<Measurement[]>([])
  const [error, setError] = useState('')
  const [reloadKey, setReloadKey] = useState(0)
  const [dialog, setDialog] = useState<'register' | 'ficha' | null>(null)
  const [feedback, setFeedback] = useState<Feedback | null>(null)
  const ops = useMemo(() => studentMeasurementOps(linkId), [linkId])

  useEffect(() => {
    let active = true
    setError('')
    getStudentProfile(linkId)
      .then(async result => {
        const list = result.canViewMeasurements ? await listStudentMeasurements(linkId) : []
        if (active) { setData(result); setMeasurements(list) }
      })
      .catch(err => { if (active) setError(errorMessage(err, 'Não foi possível carregar a ficha.')) })
    return () => { active = false }
  }, [linkId, reloadKey])

  const refresh = useCallback(async (message?: string) => {
    try {
      const fresh = await getStudentProfile(linkId)
      setData(fresh)
      setMeasurements(fresh.canViewMeasurements ? await listStudentMeasurements(linkId) : [])
      if (message) setFeedback({ text: message })
    } catch (err) {
      // Ex.: o aluno revogou a permissão entre a ação e a recarga.
      setFeedback({ text: errorMessage(err, 'Não foi possível atualizar a ficha.'), tone: 'error' })
    }
  }, [linkId])

  if (error) return <StateMessage kind="error" text={error} onRetry={() => setReloadKey(key => key + 1)} />
  if (!data) return <StateMessage kind="loading" text="Carregando ficha..." rows={2} />
  if (!data.canViewMeasurements || !data.profile) {
    return <div className="side-empty"><LockSimple size={22} weight="duotone" aria-hidden="true" /><p>O aluno não liberou a visualização da ficha e das medidas para você. Ele pode liberar em Meu perfil › Profissionais.</p></div>
  }
  const profile = data.profile
  const canEdit = data.canEditMeasurements
  return <>
    <FeedbackBanner feedback={feedback} onDismiss={() => setFeedback(null)} />
    <section className="profile-section">
      <SectionHeader title="Ficha" action={<span className={`chip${canEdit ? ' chip-done' : ''}`}>{canEdit ? 'Pode editar' : 'Somente leitura'}</span>} />
      <FichaSummary profile={profile}
        footer={<FichaStatus profile={profile} measurements={measurements} ownerId={profile.userId} />}
        actions={canEdit ? <>
          <button className="button" type="button" onClick={() => setDialog('register')}><Plus size={18} weight="bold" />Registrar medida</button>
          <button className="button secondary" type="button" onClick={() => setDialog('ficha')}><PencilSimple size={18} />Editar ficha</button>
        </> : undefined} />
      {!canEdit && <p className="field-hint">O aluno permitiu só a visualização. Para registrar ou corrigir medidas, ele precisa liberar a edição.</p>}
    </section>
    <section className="profile-section">
      <SectionHeader title="Medidas" />
      <WeightTrend items={measurements} />
      <MeasurementHistory items={measurements} ownerId={profile.userId} ops={canEdit ? ops : undefined} onChanged={refresh} />
    </section>
    {dialog === 'register' && <MeasurementDialog initial={{ kind: 'register' }} ops={ops} onClose={() => setDialog(null)} onDone={message => refresh(message)} />}
    {dialog === 'ficha' && <FichaEditDialog profile={profile} onClose={() => setDialog(null)}
      onSave={async input => { setData(await updateStudentProfile(linkId, input)); setFeedback({ text: 'Ficha salva.' }) }} />}
  </>
}

/** Perfil do aluno para o personal: treinos, ficha e evolução (STEP-21; v0.1.8). */
export default function StudentDetail() {
  const { id } = useParams<{ id: string }>()
  const [student, setStudent] = useState<Student | null>(null)
  const [workouts, setWorkouts] = useState<WorkoutSummary[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [reloadKey, setReloadKey] = useState(0)
  const [feedback, setFeedback] = useRouteFeedback()
  const back = useBackTarget({ to: '/students', label: 'Alunos' })
  const [params, setParams] = useSearchParams()
  // Trocar de aba mantém a origem do "Voltar" (state da navegação).
  const fromHereState = useLocation().state
  const tab = (TABS.some(t => t.value === params.get('tab')) ? params.get('tab') : 'overview') as Tab
  const changeTab = (value: Tab) => setParams(value === 'overview' ? {} : { tab: value }, { replace: true, state: fromHereState })
  const loadEvolution = useCallback((range: EvolutionRange) => getStudentEvolution(id ?? '', range), [id])
  const loadAnamnesis = useCallback(() => getStudentAnamnesis(id ?? ''), [id])
  const loadHistory = useCallback((filter: HistoryFilter) => getStudentHistory(id ?? '', filter), [id])
  const historyHref = useCallback((executionId: number) => `/students/${id}/history/${executionId}`, [id])

  useEffect(() => {
    if (!id) return
    let active = true
    setLoading(true)
    setError('')
    Promise.all([getStudentById(id), listStudentWorkouts(id)])
      .then(([item, list]) => { if (active) { setStudent(item); setWorkouts(list) } })
      .catch(err => { if (active) setError(errorMessage(err, 'Não foi possível carregar o aluno.')) })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [id, reloadKey])

  if (loading) return <section className="page-section"><StateMessage kind="loading" text="Carregando aluno..." /></section>
  if (error || !student) return <section className="page-section"><BackLink {...back} /><StateMessage kind="error" text={error || 'Aluno não encontrado.'} onRetry={() => setReloadKey(key => key + 1)} /></section>

  const lastCompletion = workouts
    .map(w => w.lastCompletedAt)
    .filter((value): value is string => Boolean(value))
    .sort()
    .at(-1)
  const fromHere = { from: `/students/${student.id}`, fromLabel: 'Perfil do aluno' }
  const createWorkoutPath = `/workouts/new?studentId=${student.id}`

  return <section className="page-section">
    <BackLink {...back} />
    <FeedbackBanner feedback={feedback} onDismiss={() => setFeedback(null)} />
    <header className="profile-hero">
      <StudentAvatar name={student.name} />
      <div className="profile-hero-copy">
        <h1>{student.name}</h1>
        <small>{student.username ? `@${student.username} · ` : ''}{student.email} · desde {formatDate(student.createdAt)}</small>
        {student.origin === 'LINKED' && <span className="chip">Vinculado por convite</span>}
      </div>
      {student.origin !== 'LINKED' && <Link className="icon-button profile-edit" to={`/students/${student.id}/edit`} state={fromHere} aria-label="Editar aluno"><PencilSimple size={20} /></Link>}
      <dl className="profile-stats">
        <div><dt>treinos ativos</dt><dd>{workouts.length}</dd></div>
        <div><dt>conclusões</dt><dd>{workouts.reduce((sum, w) => sum + w.completionCount, 0)}</dd></div>
        <div><dt>última conclusão</dt><dd className="small">{lastCompletion ? timeAgo(lastCompletion) : '—'}</dd></div>
      </dl>
    </header>

    <Link className="button page-cta" to={createWorkoutPath} state={fromHere}><Plus size={19} weight="bold" />Criar treino para este aluno</Link>

    <div className="detail-tabs"><Segmented label="Seções do aluno" options={TABS} value={tab} onChange={changeTab} /></div>

    {tab === 'overview' && <section className="home-section"><OverviewPanel student={student} workouts={workouts} onTab={changeTab} /></section>}
    {tab === 'workouts' && <section className="home-section">
      <SectionHeader title="Treinos" />
      {workouts.length === 0
        ? <div className="side-empty"><ClipboardText size={22} weight="duotone" aria-hidden="true" /><p>Nenhum treino atribuído ainda.</p></div>
        : <WorkoutSummaryList workouts={workouts} linkTo={w => `/workouts/${w.id}`} linkState={fromHere} showStatus />}
      <SharedIndependentWorkouts linkId={String(student.id)} />
    </section>}
    {tab === 'history' && <section className="home-section"><SectionHeader title="Histórico de treinos" />
      <HistoryView load={loadHistory} detailHref={historyHref} emptyText="Nenhuma sessão visível para você ainda." /></section>}
    {tab === 'ficha' && <section className="home-section"><FichaPanel linkId={String(student.id)} /></section>}
    {tab === 'evolution' && <section className="home-section"><EvolutionView load={loadEvolution} viewer="personal" /></section>}
    {tab === 'anamnese' && <section className="home-section"><SectionHeader title="Anamnese" /><SharedAnamnesisPanel load={loadAnamnesis} /></section>}
  </section>
}

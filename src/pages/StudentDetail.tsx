import { ClipboardText, LockSimple, PencilSimple, Plus } from '@phosphor-icons/react'
import { useCallback, useEffect, useState } from 'react'
import { Link, useLocation, useParams, useSearchParams } from 'react-router-dom'
import BackLink, { useBackTarget } from '../components/BackLink'
import EvolutionView from '../components/EvolutionView'
import FeedbackBanner, { useRouteFeedback } from '../components/FeedbackBanner'
import { MeasurementForm, MeasurementHistory, ProfileForm, ProfileSummary } from '../components/profile/ProfileParts'
import Segmented from '../components/Segmented'
import SectionHeader from '../components/SectionHeader'
import StateMessage from '../components/StateMessage'
import StudentAvatar from '../components/StudentAvatar'
import WorkoutSummaryList from '../components/WorkoutSummaryList'
import { errorMessage } from '../services/api'
import { EvolutionRange, getStudentEvolution } from '../services/evolution'
import { addStudentMeasurement, getStudentProfile, listStudentMeasurements, Measurement, PersonalProfile, updateStudentProfile } from '../services/profile'
import { getStudentById, Student } from '../services/students'
import { listStudentWorkouts, WorkoutSummary } from '../services/workouts'
import { formatDate } from '../utils/format'
import { timeAgo } from '../utils/visual'

type Tab = 'workouts' | 'ficha' | 'evolution'
const TABS: { value: Tab; label: string }[] = [
  { value: 'workouts', label: 'Treinos' },
  { value: 'ficha', label: 'Ficha' },
  { value: 'evolution', label: 'Evolução' },
]

/**
 * Ficha do aluno pela ótica do personal (v0.1.8). Tudo passa pelas permissões do vínculo, decididas pelo
 * aluno e conferidas no backend: sem "ver", a API não devolve medidas; sem "editar", recusa o registro.
 */
function FichaPanel({ linkId }: { linkId: string }) {
  const [data, setData] = useState<PersonalProfile | null>(null)
  const [measurements, setMeasurements] = useState<Measurement[]>([])
  const [error, setError] = useState('')
  const [reloadKey, setReloadKey] = useState(0)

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

  if (error) return <StateMessage kind="error" text={error} onRetry={() => setReloadKey(key => key + 1)} />
  if (!data) return <StateMessage kind="loading" text="Carregando ficha..." rows={2} />
  if (!data.canViewMeasurements || !data.profile) {
    return <div className="side-empty"><LockSimple size={22} weight="duotone" aria-hidden="true" /><p>O aluno não liberou a visualização da ficha e das medidas para você. Ele pode liberar em Perfil › Personais e permissões.</p></div>
  }
  const profile = data.profile
  return <>
    <section className="evo-card">
      <SectionHeader title="Ficha" action={<span className={`chip${data.canEditMeasurements ? ' chip-done' : ''}`}>{data.canEditMeasurements ? 'Pode editar' : 'Somente leitura'}</span>} />
      <ProfileSummary profile={profile} />
      {data.canEditMeasurements
        ? <ProfileForm idPrefix="student" profile={profile} onSave={async input => { setData(await updateStudentProfile(linkId, input)) }} />
        : <p className="field-hint">O aluno permitiu só a visualização. Para registrar medidas, ele precisa liberar a edição.</p>}
    </section>
    <section className="evo-card">
      <SectionHeader title="Medidas" />
      {data.canEditMeasurements && <MeasurementForm idPrefix="student-measure" onSubmit={async (input, key) => {
        await addStudentMeasurement(linkId, input, key)
        const [fresh, list] = await Promise.all([getStudentProfile(linkId), listStudentMeasurements(linkId)])
        setData(fresh)
        setMeasurements(list)
      }} />}
      <MeasurementHistory items={measurements} ownerId={profile.userId} />
    </section>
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
  const tab = (TABS.some(t => t.value === params.get('tab')) ? params.get('tab') : 'workouts') as Tab
  const loadEvolution = useCallback((range: EvolutionRange) => getStudentEvolution(id ?? '', range), [id])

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

    <div className="detail-tabs"><Segmented label="Seções do aluno" options={TABS} value={tab} onChange={value => setParams(value === 'workouts' ? {} : { tab: value }, { replace: true, state: fromHereState })} /></div>

    {tab === 'workouts' && <section className="home-section">
      <SectionHeader title="Treinos" />
      {workouts.length === 0
        ? <div className="side-empty"><ClipboardText size={22} weight="duotone" aria-hidden="true" /><p>Nenhum treino atribuído ainda.</p></div>
        : <WorkoutSummaryList workouts={workouts} linkTo={w => `/workouts/${w.id}`} linkState={fromHere} showStatus />}
    </section>}
    {tab === 'ficha' && <section className="home-section"><FichaPanel linkId={String(student.id)} /></section>}
    {tab === 'evolution' && <section className="home-section"><EvolutionView load={loadEvolution} viewer="personal" /></section>}
  </section>
}

import { ArrowLeft, ArrowRight, Barbell, BowlFood, CheckCircle, CloudCheck, CloudSlash, FirstAidKit, PencilSimple, Plus, SunHorizon, Target, WarningCircle } from '@phosphor-icons/react'
import { ReactNode, useCallback, useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import AnamnesisView from '../components/anamnesis/AnamnesisView'
import { MultiChoice, SingleChoice, TextAnswer } from '../components/anamnesis/Choices'
import BackLink from '../components/BackLink'
import { FichaEditDialog, MeasurementDialog, age } from '../components/profile/ProfileParts'
import StateMessage from '../components/StateMessage'
import {
  ACTIVITY_LEVEL, AnamnesisStep, Answers, DAILY_ROUTINE, EXPERIENCE, getMyAnamnesis, isVersionConflict, MEALS, PERIODS,
  PRACTICES, RESTRICTIONS, saveMyDraft, startMyAnamnesis, submitMyAnamnesis, WATER, WEEKLY_FREQUENCY, YES_NO, YesNo,
} from '../services/anamnesis'
import { ApiError, errorMessage } from '../services/api'
import { getMyProfile, goalLabel, myMeasurementOps, Profile, updateMyProfile } from '../services/profile'
import { formatDateTime } from '../utils/format'
import { formatNumber } from '../components/charts/Charts'

type SaveState = 'idle' | 'pending' | 'saving' | 'saved' | 'error' | 'conflict'

const STEPS: { id: AnamnesisStep; title: string; short: string; icon: ReactNode; shared: string }[] = [
  { id: 'general', title: 'Informações gerais', short: 'Geral', icon: <SunHorizon size={20} weight="duotone" />, shared: 'A rotina acompanha qualquer parte que você liberar.' },
  { id: 'activity', title: 'Atividade física', short: 'Atividade', icon: <Barbell size={20} weight="duotone" />, shared: 'Visível só para quem você liberar “Atividade física”.' },
  { id: 'health', title: 'Saúde e limitações', short: 'Saúde', icon: <FirstAidKit size={20} weight="duotone" />, shared: 'Visível só para quem você liberar “Saúde e limitações”.' },
  { id: 'nutrition', title: 'Hábitos alimentares', short: 'Alimentação', icon: <BowlFood size={20} weight="duotone" />, shared: 'Visível só para quem você liberar “Alimentação”.' },
  { id: 'goals', title: 'Objetivos e observações', short: 'Objetivos', icon: <Target size={20} weight="duotone" />, shared: 'Objetivos de treino seguem “Atividade”; de alimentação, “Alimentação”; o restante, qualquer parte liberada.' },
  { id: 'review', title: 'Revisar e concluir', short: 'Revisão', icon: <CheckCircle size={20} weight="duotone" />, shared: '' },
]

const AUTOSAVE_MS = 1200
const MEAL_COUNTS = [1, 2, 3, 4, 5, 6, 7].map(value => ({ value, label: value === 7 ? '7+' : String(value) }))
const DAYS = [0, 1, 2, 3, 4, 5, 6, 7].map(value => ({ value, label: String(value) }))

/** Pergunta sim/não/prefiro não informar com detalhe opcional só quando "sim". */
function YesNoQuestion({ legend, value, details, onValue, onDetails, detailLabel }: {
  legend: string; value: YesNo | null | undefined; details: string | null | undefined
  onValue: (value: YesNo | null) => void; onDetails: (value: string) => void; detailLabel: string
}) {
  return <div className="question-block">
    <SingleChoice legend={legend} options={YES_NO} value={value} onChange={onValue} />
    {value === 'YES' && <TextAnswer label={detailLabel} value={details} onChange={onDetails} max={500} />}
  </div>
}

/**
 * Anamnese em etapas (v1.2.0 / v0.1.1), mobile-first. Rascunho salvo NO SERVIDOR automaticamente (ao
 * trocar de etapa, após uma pausa na digitação e ao sair da aba), com a versão conferida a cada escrita:
 * se outro aparelho salvou antes, nada é sobrescrito e o aluno escolhe carregar a versão mais recente.
 * Etapa A usa a ficha existente (peso, altura, nascimento e objetivo não são copiados para a anamnese).
 */
export default function AnamnesisWizard() {
  const navigate = useNavigate()
  const [answers, setAnswers] = useState<Answers>({})
  const [step, setStep] = useState<AnamnesisStep>('general')
  const [profile, setProfile] = useState<Profile | null>(null)
  const [hasCurrent, setHasCurrent] = useState(false)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [reloadKey, setReloadKey] = useState(0)
  const [save, setSave] = useState<SaveState>('idle')
  const [savedAt, setSavedAt] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [submitError, setSubmitError] = useState('')
  const [missing, setMissing] = useState<Record<string, string>>({})
  const [acknowledged, setAcknowledged] = useState(false)
  const [dialog, setDialog] = useState<'ficha' | 'measure' | null>(null)

  const version = useRef(0)
  const latest = useRef<{ answers: Answers; step: AnamnesisStep }>({ answers: {}, step: 'general' })
  const dirty = useRef(false)
  const conflict = useRef(false)
  const inFlight = useRef<Promise<boolean> | null>(null)
  const timer = useRef<number | undefined>(undefined)
  const top = useRef<HTMLDivElement>(null)

  // ------------------------------------------------------------ carga (inicia se preciso; retoma de onde parou)
  useEffect(() => {
    let active = true
    setLoading(true)
    setLoadError('')
    ;(async () => {
      let state = await getMyAnamnesis()
      if (state.status === 'NOT_STARTED') state = await startMyAnamnesis()
      const fichas = await getMyProfile()
      if (!active) return
      const initial = state.draft?.answers ?? state.current?.answers ?? {}
      const initialStep = state.draft?.step ?? 'general'
      version.current = state.version ?? 0
      latest.current = { answers: initial, step: initialStep }
      dirty.current = false
      conflict.current = false
      setAnswers(initial)
      setStep(initialStep)
      setHasCurrent(Boolean(state.current))
      setSavedAt(state.draft?.updatedAt ?? null)
      setSave(state.draft ? 'saved' : 'idle')
      setProfile(fichas)
    })()
      .catch(err => { if (active) setLoadError(errorMessage(err, 'Não foi possível abrir sua anamnese.')) })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [reloadKey])

  // ------------------------------------------------------------ salvamento do rascunho (um por vez, versão conferida)
  const persist = useCallback(async (): Promise<boolean> => {
    window.clearTimeout(timer.current)
    if (inFlight.current) await inFlight.current
    if (conflict.current) return false
    if (!dirty.current) return true
    dirty.current = false
    const { answers: toSave, step: atStep } = latest.current
    setSave('saving')
    const request = saveMyDraft(version.current, atStep, toSave)
      .then(state => {
        version.current = state.version ?? version.current
        setSavedAt(state.draft?.updatedAt ?? null)
        setSave(dirty.current ? 'pending' : 'saved')
        return true
      })
      .catch(err => {
        if (isVersionConflict(err)) { conflict.current = true; setSave('conflict') }
        else { dirty.current = true; setSave('error') }
        return false
      })
      .finally(() => { inFlight.current = null })
    inFlight.current = request
    return request
  }, [])

  const schedule = useCallback(() => {
    dirty.current = true
    setSave(current => current === 'conflict' ? current : 'pending')
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => { void persist() }, AUTOSAVE_MS)
  }, [persist])

  // Sair da aba/fechar: tenta salvar; com alteração ainda não salva, o navegador pede confirmação.
  useEffect(() => {
    const onHide = () => { if (document.visibilityState === 'hidden') void persist() }
    const onUnload = (event: BeforeUnloadEvent) => { if (dirty.current || inFlight.current) event.preventDefault() }
    document.addEventListener('visibilitychange', onHide)
    window.addEventListener('beforeunload', onUnload)
    return () => {
      document.removeEventListener('visibilitychange', onHide)
      window.removeEventListener('beforeunload', onUnload)
      window.clearTimeout(timer.current)
      if (dirty.current) void persist() // troca de tela dentro do app
    }
  }, [persist])

  function update<K extends keyof Answers>(section: K, patch: Partial<NonNullable<Answers[K]>>) {
    const next: Answers = { ...latest.current.answers, [section]: { ...(latest.current.answers[section] ?? {}), ...patch } }
    latest.current = { ...latest.current, answers: next }
    setAnswers(next)
    if (Object.keys(missing).length) setMissing({})
    schedule()
  }

  function goTo(next: AnamnesisStep) {
    latest.current = { ...latest.current, step: next }
    dirty.current = true
    setStep(next)
    setSubmitError('')
    void persist()
    top.current?.scrollIntoView({ block: 'start', behavior: 'smooth' })
  }

  async function exit() {
    await persist()
    navigate('/my-anamnesis')
  }

  async function submit() {
    if (submitting) return
    setSubmitting(true)
    setSubmitError('')
    window.clearTimeout(timer.current)
    if (inFlight.current) await inFlight.current
    if (conflict.current) { setSubmitting(false); return }
    try {
      await submitMyAnamnesis(version.current, latest.current.answers)
      dirty.current = false
      navigate('/my-anamnesis', { replace: true, state: { feedback: hasCurrent ? 'Anamnese atualizada. A versão anterior continua no histórico.' : 'Anamnese concluída. Obrigado por compartilhar.' } })
    } catch (err) {
      if (isVersionConflict(err)) { conflict.current = true; setSave('conflict') }
      else if (err instanceof ApiError && err.status === 400 && Object.keys(err.fieldErrors).length) setMissing(err.fieldErrors)
      else setSubmitError(errorMessage(err, 'Não foi possível concluir agora. Suas respostas continuam salvas.'))
      setSubmitting(false)
    }
  }

  if (loading) return <section className="page-section"><StateMessage kind="loading" text="Abrindo sua anamnese..." rows={2} /></section>
  if (loadError || !profile) return <section className="page-section"><BackLink to="/my-anamnesis" label="Anamnese" /><StateMessage kind="error" text={loadError || 'Anamnese indisponível.'} onRetry={() => setReloadKey(key => key + 1)} /></section>

  const index = STEPS.findIndex(item => item.id === step)
  const current = STEPS[index]
  const a = answers
  const requiredMissing = {
    ...(a.activity?.level ? {} : { 'activity.level': 'Conte como está sua atividade física hoje.' }),
    ...(a.nutrition?.mealsPerDay ? {} : { 'nutrition.mealsPerDay': 'Informe quantas refeições você costuma fazer por dia.' }),
    ...missing,
  }

  return <section className="page-section wizard" aria-labelledby="wizard-title">
    <div ref={top} className="wizard-top">
      <button className="back-link" type="button" onClick={exit}><ArrowLeft size={18} weight="bold" aria-hidden="true" /><span>Anamnese</span></button>
      <SaveIndicator state={save} savedAt={savedAt} onRetry={() => { dirty.current = true; void persist() }} />
    </div>

    <header className="wizard-head">
      <p className="wizard-count">Etapa {index + 1} de {STEPS.length}</p>
      <h1 id="wizard-title">{current.icon}{current.title}</h1>
      <ol className="wizard-progress" aria-label="Etapas">
        {STEPS.map((item, i) => <li key={item.id} className={i < index ? 'done' : i === index ? 'current' : ''}>
          <button type="button" onClick={() => goTo(item.id)} aria-current={i === index ? 'step' : undefined} aria-label={`${item.short}${i < index ? ' (visitada)' : ''}`}>
            <span className="visually-hidden">{item.short}</span>
          </button>
        </li>)}
      </ol>
      {current.shared && <p className="wizard-shared">{current.shared}</p>}
    </header>

    {save === 'conflict' && <div className="feedback feedback-error" role="alert">
      <WarningCircle size={20} weight="duotone" aria-hidden="true" />
      <p>Suas respostas foram alteradas em outro aparelho ou aba. Para não sobrescrever nada, carregue a versão mais recente.</p>
      <button className="feedback-action" type="button" onClick={() => setReloadKey(key => key + 1)}>Carregar</button>
    </div>}

    <div className="wizard-step" key={step}>
      {step === 'general' && <>
        <div className="question-block ficha-reuse">
          <p className="question-title">Da sua ficha</p>
          <dl className="ficha-mini">
            <div><dt>Nome</dt><dd>{profile.name}</dd></div>
            <div><dt>Idade</dt><dd>{profile.birthDate ? `${age(profile.birthDate)} anos` : 'Não informada'}</dd></div>
            <div><dt>Objetivo</dt><dd>{goalLabel(profile.goal) ?? 'Não informado'}</dd></div>
            <div><dt>Peso</dt><dd>{profile.current.weightKg != null ? `${formatNumber(profile.current.weightKg)} kg` : '—'}</dd></div>
            <div><dt>Altura</dt><dd>{profile.current.heightCm != null ? `${formatNumber(profile.current.heightCm)} cm` : '—'}</dd></div>
          </dl>
          <div className="ficha-mini-actions">
            <button className="button secondary" type="button" onClick={() => setDialog('ficha')}><PencilSimple size={17} />Objetivo e nascimento</button>
            <button className="button secondary" type="button" onClick={() => setDialog('measure')}><Plus size={17} weight="bold" />Registrar medida</button>
          </div>
          <small className="field-hint">Esses dados ficam na sua ficha e são atualizados lá, com histórico.</small>
        </div>
        <SingleChoice legend="Como é o seu dia a dia?" options={DAILY_ROUTINE} value={a.general?.dailyRoutine} onChange={value => update('general', { dailyRoutine: value })} columns="wide" />
        <TextAnswer label="Algo sobre sua rotina" hint="Ex.: horários de trabalho, turnos, deslocamentos." value={a.general?.routineNotes} onChange={value => update('general', { routineNotes: value })} max={500} />
      </>}

      {step === 'activity' && <>
        <SingleChoice legend="Hoje você se considera" required options={ACTIVITY_LEVEL} value={a.activity?.level} onChange={value => update('activity', { level: value })} error={missing['activity.level']} />
        <SingleChoice legend="Quantas vezes por semana costuma se exercitar?" options={WEEKLY_FREQUENCY} value={a.activity?.weeklyFrequency} onChange={value => update('activity', { weeklyFrequency: value })} />
        <SingleChoice legend="Experiência com treino" options={EXPERIENCE} value={a.activity?.experience} onChange={value => update('activity', { experience: value })} columns="wide" />
        <MultiChoice legend="O que você pratica ou já praticou?" options={PRACTICES} value={a.activity?.practices} onChange={value => update('activity', { practices: value })} />
        {a.activity?.practices?.includes('OTHER') && <TextAnswer label="Qual outra atividade?" rows={1} value={a.activity?.otherPractice} onChange={value => update('activity', { otherPractice: value })} max={120} />}
        <SingleChoice legend="Quantos dias por semana você tem disponíveis?" options={DAYS} value={a.activity?.availableDays} onChange={value => update('activity', { availableDays: value })} />
        <MultiChoice legend="Melhores períodos" options={PERIODS} value={a.activity?.preferredPeriods} onChange={value => update('activity', { preferredPeriods: value })} />
        <TextAnswer label="Observações sobre atividade física" value={a.activity?.notes} onChange={value => update('activity', { notes: value })} max={500} />
      </>}

      {step === 'health' && <>
        <p className="wizard-note">Responda só o que quiser compartilhar. Estas respostas não são uma avaliação médica nem uma liberação para praticar exercícios.</p>
        <YesNoQuestion legend="Você tem alguma limitação física?" value={a.health?.limitations} details={a.health?.limitationsDetails}
          onValue={value => update('health', { limitations: value })} onDetails={value => update('health', { limitationsDetails: value })} detailLabel="Qual limitação?" />
        <YesNoQuestion legend="Já teve alguma lesão relevante?" value={a.health?.pastInjuries} details={a.health?.pastInjuriesDetails}
          onValue={value => update('health', { pastInjuries: value })} onDetails={value => update('health', { pastInjuriesDetails: value })} detailLabel="Conte brevemente" />
        <YesNoQuestion legend="Algum profissional de saúde indicou restrições?" value={a.health?.professionalRestrictions} details={a.health?.professionalRestrictionsDetails}
          onValue={value => update('health', { professionalRestrictions: value })} onDetails={value => update('health', { professionalRestrictionsDetails: value })} detailLabel="Qual restrição foi indicada?" />
        <YesNoQuestion legend="Sente algum desconforto ao se exercitar?" value={a.health?.exerciseDiscomfort} details={a.health?.exerciseDiscomfortDetails}
          onValue={value => update('health', { exerciseDiscomfort: value })} onDetails={value => update('health', { exerciseDiscomfortDetails: value })} detailLabel="Em que situação?" />
        <TextAnswer label="Outras informações de saúde que considere importantes" value={a.health?.otherNotes} onChange={value => update('health', { otherNotes: value })} max={1000} rows={3} />
      </>}

      {step === 'nutrition' && <>
        <SingleChoice legend="Quantas refeições você costuma fazer por dia?" required options={MEAL_COUNTS} value={a.nutrition?.mealsPerDay} onChange={value => update('nutrition', { mealsPerDay: value })} error={missing['nutrition.mealsPerDay']} />
        <MultiChoice legend="Quais refeições fazem parte do seu dia?" options={MEALS} value={a.nutrition?.usualMeals} onChange={value => update('nutrition', { usualMeals: value })} />
        <TextAnswer label="Horários habituais" rows={1} placeholder="Ex.: café 7h, almoço 12h30, jantar 20h" value={a.nutrition?.mealTimes} onChange={value => update('nutrition', { mealTimes: value })} max={300} />
        <MultiChoice legend="Restrições que você já sabe que tem" hint="Só o que já foi informado a você ou que você segue por escolha." options={RESTRICTIONS} value={a.nutrition?.restrictions} onChange={value => update('nutrition', { restrictions: value })} />
        <TextAnswer label="Detalhes das restrições" value={a.nutrition?.restrictionsDetails} onChange={value => update('nutrition', { restrictionsDetails: value })} max={500} />
        <TextAnswer label="Alimentos de que você gosta" value={a.nutrition?.preferences} onChange={value => update('nutrition', { preferences: value })} max={500} />
        <TextAnswer label="Alimentos que você evita" value={a.nutrition?.avoidedFoods} onChange={value => update('nutrition', { avoidedFoods: value })} max={500} />
        <TextAnswer label="Como é sua rotina alimentar?" hint="Ex.: onde costuma comer, quem prepara, refeições fora de casa." value={a.nutrition?.routine} onChange={value => update('nutrition', { routine: value })} max={500} />
        <SingleChoice legend="Quanto de água você costuma beber por dia?" options={WATER} value={a.nutrition?.waterIntake} onChange={value => update('nutrition', { waterIntake: value })} />
        <TextAnswer label="Dificuldades com a alimentação" value={a.nutrition?.difficulties} onChange={value => update('nutrition', { difficulties: value })} max={500} />
      </>}

      {step === 'goals' && <>
        <TextAnswer label="O que você quer alcançar com o treino?" value={a.goals?.trainingGoals} onChange={value => update('goals', { trainingGoals: value })} max={500} />
        <TextAnswer label="E com a alimentação?" value={a.goals?.nutritionGoals} onChange={value => update('goals', { nutritionGoals: value })} max={500} />
        <TextAnswer label="O que mais dificulta hoje?" value={a.goals?.challenges} onChange={value => update('goals', { challenges: value })} max={500} />
        <TextAnswer label="O que você espera do acompanhamento?" value={a.goals?.expectations} onChange={value => update('goals', { expectations: value })} max={500} />
        <TextAnswer label="Mais alguma observação?" value={a.goals?.notes} onChange={value => update('goals', { notes: value })} max={1000} rows={3} />
      </>}

      {step === 'review' && <>
        {Object.keys(requiredMissing).length > 0 && <div className="review-missing" role="status">
          <strong>Falta pouco para concluir</strong>
          <ul>
            {requiredMissing['activity.level'] && <li><button className="inline-link" type="button" onClick={() => goTo('activity')}>{requiredMissing['activity.level']}</button></li>}
            {requiredMissing['nutrition.mealsPerDay'] && <li><button className="inline-link" type="button" onClick={() => goTo('nutrition')}>{requiredMissing['nutrition.mealsPerDay']}</button></li>}
          </ul>
        </div>}
        <AnamnesisView answers={answers} />
        <label className="ack">
          <input type="checkbox" checked={acknowledged} onChange={event => setAcknowledged(event.target.checked)} />
          <span>Entendo que estas respostas são informadas por mim, não substituem avaliação de um profissional de saúde e não são uma liberação médica para exercícios.</span>
        </label>
        {submitError && <p className="form-error" role="alert">{submitError}</p>}
        <p className="field-hint">Você decide quem vê cada parte em <Link className="inline-link" to="/my-profile?tab=links">Perfil › Profissionais</Link>.</p>
      </>}
    </div>

    <nav className="wizard-nav" aria-label="Navegação da anamnese">
      {index > 0
        ? <button className="button secondary" type="button" onClick={() => goTo(STEPS[index - 1].id)}><ArrowLeft size={18} weight="bold" />Voltar</button>
        : <button className="button secondary" type="button" onClick={exit}>Continuar depois</button>}
      {step !== 'review'
        ? <button className="button" type="button" onClick={() => goTo(STEPS[index + 1].id)}>{step === 'goals' ? 'Revisar' : 'Continuar'}<ArrowRight size={18} weight="bold" /></button>
        : <button className="button" type="button" onClick={submit} disabled={submitting || !acknowledged || save === 'conflict' || Object.keys(requiredMissing).length > 0} aria-busy={submitting}>
            {submitting && <span className="spinner" aria-hidden="true" />}{hasCurrent ? 'Salvar atualização' : 'Concluir anamnese'}
          </button>}
    </nav>

    {dialog === 'ficha' && <FichaEditDialog profile={profile} onClose={() => setDialog(null)}
      onSave={async input => { setProfile(await updateMyProfile(input)) }} />}
    {dialog === 'measure' && <MeasurementDialog initial={{ kind: 'register' }} ops={myMeasurementOps} onClose={() => setDialog(null)}
      onDone={async () => { setProfile(await getMyProfile()) }} />}
  </section>
}

function SaveIndicator({ state, savedAt, onRetry }: { state: SaveState; savedAt: string | null; onRetry: () => void }) {
  if (state === 'saving' || state === 'pending') return <span className="save-indicator" role="status"><span className="spinner" aria-hidden="true" />Salvando…</span>
  if (state === 'error') return <span className="save-indicator error" role="status"><CloudSlash size={16} weight="bold" aria-hidden="true" />Não salvo. <button className="inline-link" type="button" onClick={onRetry}>Tentar de novo</button></span>
  if (state === 'conflict') return <span className="save-indicator error" role="status"><CloudSlash size={16} weight="bold" aria-hidden="true" />Pausado</span>
  if (state === 'saved') return <span className="save-indicator" role="status" title={savedAt ? `Rascunho salvo em ${formatDateTime(savedAt)}` : undefined}><CloudCheck size={16} weight="bold" aria-hidden="true" />Rascunho salvo</span>
  return null
}

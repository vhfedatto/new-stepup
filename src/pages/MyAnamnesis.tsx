import { ArrowRight, ClockCounterClockwise, LockSimple, Notebook, PencilSimple, ShieldCheck, Trash } from '@phosphor-icons/react'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import AnamnesisView from '../components/anamnesis/AnamnesisView'
import BackLink from '../components/BackLink'
import { useConfirm } from '../components/ConfirmDialog'
import FeedbackBanner, { useRouteFeedback } from '../components/FeedbackBanner'
import FormDialog from '../components/FormDialog'
import SectionHeader from '../components/SectionHeader'
import StateMessage from '../components/StateMessage'
import {
  AnamnesisState, discardMyDraft, eraseMyAnamnesis, getMyAnamnesis, getMyRevision, isVersionConflict, listMyRevisions,
  RevisionDetail, RevisionSummary, SECTION_LABEL, STATUS_LABEL,
} from '../services/anamnesis'
import { errorMessage } from '../services/api'
import { LinkView, listMyLinks } from '../services/links'
import { listMyNutritionLinks, NutritionLink } from '../services/nutrition'
import { formatDate, formatDateTime } from '../utils/format'

const STEP_LABEL: Record<string, string> = {
  general: 'Informações gerais', activity: 'Atividade física', health: 'Saúde e limitações',
  nutrition: 'Hábitos alimentares', goals: 'Objetivos', review: 'Revisão',
}

type Viewer = { name: string; role: string; parts: string[] }

/** Quem vê o quê, a partir das permissões reais dos vínculos (nada é presumido). */
function viewersOf(links: LinkView[], nutrition: NutritionLink[]): Viewer[] {
  const parts = (s: { activity: boolean; health: boolean; nutrition: boolean }) =>
    [s.activity && 'Atividade', s.health && 'Saúde', s.nutrition && 'Alimentação'].filter(Boolean) as string[]
  return [
    ...links.map(l => ({ name: l.personal.name ?? 'Personal', role: 'Personal', parts: parts(l.anamnesis) })),
    ...nutrition.map(l => ({ name: l.nutritionist.name ?? 'Nutricionista', role: 'Nutricionista', parts: parts(l.permissions.anamnesis) })),
  ]
}

/**
 * "Minha anamnese" (v1.2.0 / v0.1.1): status, respostas vigentes, histórico de revisões, quem tem acesso e
 * exclusão a pedido. O preenchimento/atualização acontece em /my-anamnesis/edit (por etapas).
 */
export default function MyAnamnesis() {
  const [state, setState] = useState<AnamnesisState | null>(null)
  const [revisions, setRevisions] = useState<RevisionSummary[]>([])
  const [viewers, setViewers] = useState<Viewer[]>([])
  const [error, setError] = useState('')
  const [reloadKey, setReloadKey] = useState(0)
  const [feedback, setFeedback] = useRouteFeedback()
  const [busy, setBusy] = useState(false)
  const [opened, setOpened] = useState<RevisionDetail | null>(null)
  const [confirm, confirmDialog] = useConfirm()

  useEffect(() => {
    let active = true
    setError('')
    Promise.all([getMyAnamnesis(), listMyRevisions(), listMyLinks(), listMyNutritionLinks()])
      .then(([s, r, l, n]) => { if (!active) return; setState(s); setRevisions(r); setViewers(viewersOf(l, n)) })
      .catch(err => { if (active) setError(errorMessage(err, 'Não foi possível carregar sua anamnese.')) })
    return () => { active = false }
  }, [reloadKey])

  async function discard() {
    if (state?.version == null) return
    if (!await confirm({ title: 'Descartar alterações?', message: 'As respostas concluídas continuam como estão.', confirmLabel: 'Descartar', tone: 'danger' })) return
    setBusy(true)
    try {
      setState(await discardMyDraft(state.version))
      setFeedback({ text: 'Alterações descartadas.' })
    } catch (err) {
      if (isVersionConflict(err)) setReloadKey(key => key + 1)
      setFeedback({ text: errorMessage(err, 'Não foi possível descartar.'), tone: 'error' })
    } finally {
      setBusy(false)
    }
  }

  async function erase() {
    const ok = await confirm({
      title: 'Excluir sua anamnese?',
      message: 'Todas as respostas e o histórico de versões serão apagados e deixarão de aparecer para os profissionais. Sua ficha física e seus treinos não são afetados. Esta ação não pode ser desfeita.',
      confirmLabel: 'Excluir anamnese', tone: 'danger',
    })
    if (!ok) return
    setBusy(true)
    try {
      await eraseMyAnamnesis()
      setFeedback({ text: 'Sua anamnese foi excluída.' })
      setReloadKey(key => key + 1)
    } catch (err) {
      setFeedback({ text: errorMessage(err, 'Não foi possível excluir agora.'), tone: 'error' })
    } finally {
      setBusy(false)
    }
  }

  async function openRevision(number: number) {
    try {
      setOpened(await getMyRevision(number))
    } catch (err) {
      setFeedback({ text: errorMessage(err, 'Não foi possível abrir esta versão.'), tone: 'error' })
    }
  }

  if (error) return <section className="page-section"><BackLink to="/my-nutrition" label="Nutrição" /><StateMessage kind="error" text={error} onRetry={() => setReloadKey(key => key + 1)} /></section>
  if (!state) return <section className="page-section"><StateMessage kind="loading" text="Carregando anamnese..." rows={2} /></section>

  const completed = state.current !== null
  const withAccess = viewers.filter(viewer => viewer.parts.length > 0)

  return <section className="page-section profile-page anamnesis-page">
    <BackLink to="/my-nutrition" label="Nutrição" />
    <header className="anamnesis-hero">
      <span className="anamnesis-hero-icon" aria-hidden="true"><Notebook size={26} weight="duotone" /></span>
      <div>
        <h1>Minha anamnese</h1>
        <p><span className={`chip status-${state.status.toLowerCase()}`}>{STATUS_LABEL[state.status]}</span>
          {state.current && <small> · versão {state.current.revisionNumber} de {formatDate(state.current.submittedAt)}</small>}</p>
      </div>
    </header>
    <FeedbackBanner feedback={feedback} onDismiss={() => setFeedback(null)} />

    {state.status === 'NOT_STARTED' && <div className="anamnesis-intro">
      <p>Algumas perguntas curtas sobre rotina, atividade física, saúde e alimentação ajudam seus profissionais a acompanhar você melhor.</p>
      <ul>
        <li>Cerca de 5 minutos, em 5 etapas. Quase tudo é opcional.</li>
        <li>Você pode parar e continuar depois, inclusive em outro aparelho.</li>
        <li>Ninguém vê suas respostas até você liberar, parte por parte.</li>
      </ul>
      <Link className="button" to="/my-anamnesis/edit">Começar<ArrowRight size={18} weight="bold" /></Link>
    </div>}

    {state.draft && <div className="anamnesis-resume" role="status">
      <div>
        <strong>{completed ? 'Atualização em andamento' : 'Continue de onde parou'}</strong>
        <small>{state.draft.step ? `${STEP_LABEL[state.draft.step]} · ` : ''}salvo em {formatDateTime(state.draft.updatedAt)}</small>
      </div>
      <div className="anamnesis-resume-actions">
        {completed && <button className="button secondary" type="button" onClick={discard} disabled={busy}>Descartar</button>}
        <Link className="button" to="/my-anamnesis/edit">Continuar<ArrowRight size={18} weight="bold" /></Link>
      </div>
    </div>}

    {!state.draft && state.status === 'IN_PROGRESS' && <div className="anamnesis-resume">
      <div><strong>Anamnese iniciada</strong><small>Nenhuma resposta salva ainda.</small></div>
      <Link className="button" to="/my-anamnesis/edit">Continuar<ArrowRight size={18} weight="bold" /></Link>
    </div>}

    {state.current && <section className="profile-section">
      <SectionHeader title="Minhas respostas" action={!state.draft && <Link className="section-link" to="/my-anamnesis/edit"><PencilSimple size={15} weight="bold" aria-hidden="true" />Atualizar</Link>} />
      <AnamnesisView answers={state.current.answers} />
    </section>}

    {state.status !== 'NOT_STARTED' && <section className="profile-section" aria-labelledby="access-title">
      <div className="section-header"><h2 id="access-title"><ShieldCheck size={18} weight="duotone" aria-hidden="true" /> Quem vê</h2>
        <Link className="section-link" to="/my-profile?tab=links">Gerenciar acesso</Link></div>
      {withAccess.length === 0
        ? <p className="side-empty-inline"><LockSimple size={16} weight="bold" aria-hidden="true" />Ninguém. Suas respostas são privadas até você liberar.</p>
        : <ul className="viewer-list">{withAccess.map(viewer => <li key={`${viewer.role}-${viewer.name}`}><strong>{viewer.name}</strong><small>{viewer.role} · {viewer.parts.join(', ')}</small></li>)}</ul>}
      <small className="field-hint">Profissionais veem só a versão concluída mais recente, nunca o rascunho.</small>
    </section>}

    {revisions.length > 0 && <section className="profile-section" aria-labelledby="history-title">
      <div className="section-header"><h2 id="history-title"><ClockCounterClockwise size={18} weight="duotone" aria-hidden="true" /> Histórico</h2></div>
      <ol className="revision-list">
        {revisions.map(revision => <li key={revision.revisionNumber}>
          <button type="button" onClick={() => openRevision(revision.revisionNumber)}>
            <strong>Versão {revision.revisionNumber}{revision.revisionNumber === state.current?.revisionNumber ? ' · atual' : ''}</strong>
            <small>{formatDateTime(revision.submittedAt)}{revision.revisionNumber > 1 && revision.changedSections.length ? ` · alterou ${revision.changedSections.map(s => SECTION_LABEL[s]).join(', ')}` : ''}</small>
          </button>
        </li>)}
      </ol>
    </section>}

    {state.status !== 'NOT_STARTED' && <section className="profile-section danger-zone">
      <button className="button secondary danger-text" type="button" onClick={erase} disabled={busy}><Trash size={17} />Excluir minha anamnese</button>
      <small className="field-hint">Para corrigir uma resposta, use Atualizar: a versão anterior fica no histórico.</small>
    </section>}

    {opened && <FormDialog title={`Versão ${opened.revisionNumber}`} description={`Concluída em ${formatDateTime(opened.submittedAt)}${opened.submittedByName ? ` por ${opened.submittedByName}` : ''}.`} onClose={() => setOpened(null)}>
      <AnamnesisView answers={opened.answers} />
    </FormDialog>}
    {confirmDialog}
  </section>
}

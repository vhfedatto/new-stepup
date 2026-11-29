import { ArrowRight, Bell, BowlFood, LockSimple, Notebook } from '@phosphor-icons/react'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import FeedbackBanner, { Feedback } from '../components/FeedbackBanner'
import InviteCard, { registrationText } from '../components/InviteCard'
import StateMessage from '../components/StateMessage'
import StudentAvatar from '../components/StudentAvatar'
import { AnamnesisState, getMyAnamnesis, STATUS_LABEL } from '../services/anamnesis'
import { errorMessage } from '../services/api'
import { notifyLinksChanged } from '../services/links'
import { acceptNutritionInvite, declineNutritionInvite, listMyNutritionLinks, listNutritionInvites, NutritionLink, ReceivedNutritionRequest } from '../services/nutrition'
import { getSession } from '../services/session'
import { formatDate } from '../utils/format'

function accessSummary(link: NutritionLink) {
  const { canViewMeasurements, anamnesis } = link.permissions
  const parts = [canViewMeasurements && 'medidas', anamnesis.activity && 'atividade', anamnesis.health && 'saúde', anamnesis.nutrition && 'alimentação'].filter(Boolean)
  return parts.length ? `Vê: ${parts.join(', ')}` : 'Ainda não vê nenhum dado seu'
}

/**
 * Entrada da Nutrição para o aluno (v1.2.0 / v0.1.1): anamnese, nutricionistas vinculados e convites.
 * As permissões ficam num lugar só (Perfil › Profissionais), junto com as dos personais.
 */
export default function MyNutrition() {
  const [anamnesis, setAnamnesis] = useState<AnamnesisState | null>(null)
  const [links, setLinks] = useState<NutritionLink[]>([])
  const [invites, setInvites] = useState<ReceivedNutritionRequest[]>([])
  const [error, setError] = useState('')
  const [reloadKey, setReloadKey] = useState(0)
  const [busy, setBusy] = useState<number | null>(null)
  const [feedback, setFeedback] = useState<Feedback | null>(null)
  const username = getSession()?.user.username

  useEffect(() => {
    let active = true
    setError('')
    Promise.all([getMyAnamnesis(), listMyNutritionLinks(), listNutritionInvites()])
      .then(([a, l, i]) => { if (!active) return; setAnamnesis(a); setLinks(l); setInvites(i) })
      .catch(err => { if (active) setError(errorMessage(err, 'Não foi possível carregar a área de Nutrição.')) })
    return () => { active = false }
  }, [reloadKey])

  async function respond(invite: ReceivedNutritionRequest, accept: boolean) {
    if (busy !== null) return
    setBusy(invite.id)
    setFeedback(null)
    try {
      if (accept) {
        const link = await acceptNutritionInvite(invite.id)
        setLinks(current => [link, ...current.filter(item => item.id !== link.id)])
        setFeedback({ text: `${invite.nutritionist.name ?? 'O nutricionista'} agora acompanha você. Seus dados continuam privados até você liberar.`, action: { to: '/my-profile?tab=links', label: 'Escolher o que compartilhar' } })
      } else {
        await declineNutritionInvite(invite.id)
        setFeedback({ text: 'Convite recusado.' })
      }
      setInvites(current => current.filter(item => item.id !== invite.id))
      notifyLinksChanged()
    } catch (err) {
      setFeedback({ text: errorMessage(err, 'Não foi possível responder ao convite.'), tone: 'error' })
      listNutritionInvites().then(setInvites).catch(() => undefined)
    } finally {
      setBusy(null)
    }
  }

  if (error) return <section className="page-section"><StateMessage kind="error" text={error} onRetry={() => setReloadKey(key => key + 1)} /></section>
  if (!anamnesis) return <section className="page-section"><StateMessage kind="loading" text="Carregando..." rows={2} /></section>

  const status = anamnesis.status
  const cta = status === 'NOT_STARTED' ? 'Começar' : anamnesis.draft ? 'Continuar' : status === 'IN_PROGRESS' ? 'Continuar' : 'Ver respostas'

  return <section className="page-section profile-page">
    <header className="page-header"><h1><BowlFood size={24} weight="duotone" aria-hidden="true" /> Nutrição</h1></header>
    <FeedbackBanner feedback={feedback} onDismiss={() => setFeedback(null)} />

    {invites.length > 0 && <section className="profile-section" aria-labelledby="nutri-invites">
      <div className="section-header"><h2 id="nutri-invites"><Bell size={18} weight="duotone" aria-hidden="true" /> Convites ({invites.length})</h2></div>
      <ul className="request-list">
        {invites.map(invite => <InviteCard key={invite.id} name={invite.nutritionist.name} username={invite.nutritionist.username} role="Nutricionista"
          createdAt={invite.createdAt} extra={<small>{registrationText(invite.nutritionist.councilRegistration)}</small>}
          text="Quer acompanhar sua alimentação. Ao aceitar, ele não vê nenhum dado seu até você liberar."
          busy={busy === invite.id} disabled={busy !== null} onAccept={() => respond(invite, true)} onDecline={() => respond(invite, false)} />)}
      </ul>
    </section>}

    <section className="profile-section">
      <Link className="anamnesis-card" to="/my-anamnesis">
        <span className="anamnesis-hero-icon" aria-hidden="true"><Notebook size={24} weight="duotone" /></span>
        <span className="anamnesis-card-copy">
          <strong>Anamnese</strong>
          <small>{STATUS_LABEL[status]}{anamnesis.current ? ` · atualizada em ${formatDate(anamnesis.current.submittedAt)}` : ' · rotina, atividade, saúde e alimentação'}</small>
        </span>
        <span className="anamnesis-card-cta">{cta}<ArrowRight size={16} weight="bold" aria-hidden="true" /></span>
      </Link>
    </section>

    <section className="profile-section" aria-labelledby="nutri-links">
      <div className="section-header"><h2 id="nutri-links">Nutricionistas</h2>{links.length > 0 && <Link className="section-link" to="/my-profile?tab=links">Gerenciar acesso</Link>}</div>
      {links.length === 0
        ? <div className="side-empty"><LockSimple size={22} weight="duotone" aria-hidden="true" /><p>Nenhum nutricionista vinculado. Quando um nutricionista enviar um convite para @{username}, ele aparece aqui.</p></div>
        : <ul className="link-list">{links.map(link => <li key={link.id} className="link-card">
            <div className="link-head">
              <StudentAvatar name={link.nutritionist.name ?? 'N'} />
              <div><strong>{link.nutritionist.name}</strong><small>@{link.nutritionist.username} · desde {formatDate(link.since)}</small></div>
            </div>
            <small className="field-hint">{accessSummary(link)}</small>
          </li>)}</ul>}
    </section>
  </section>
}

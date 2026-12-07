import { ArrowRight, Bell, BowlFood, ChartLineUp, DownloadSimple, PencilSimple, Plus, UserPlus, UsersThree } from '@phosphor-icons/react'
import { useCallback, useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import FeedbackBanner, { useRouteFeedback } from '../components/FeedbackBanner'
import ScopeSwitches from '../components/anamnesis/ScopeSwitches'
import { useConfirm } from '../components/ConfirmDialog'
import InviteCard, { registrationText } from '../components/InviteCard'
import { AccountDetails, AccountDialog } from '../components/profile/AccountParts'
import ExportDialog from '../components/profile/ExportDialog'
import { FichaSummary, MeasurementDialog, MeasurementHistory, WeightTrend } from '../components/profile/ProfileParts'
import SectionHeader from '../components/SectionHeader'
import Segmented from '../components/Segmented'
import StateMessage from '../components/StateMessage'
import StudentAvatar from '../components/StudentAvatar'
import { Account, getAccount } from '../services/account'
import { errorMessage } from '../services/api'
import { AnamnesisScopes, acceptLinkRequest, declineLinkRequest, endLink, LinkView, listMyLinks, listReceivedRequests, NO_TRAINING_SCOPES, notifyLinksChanged, ReceivedRequest, setLinkPermissions, TrainingScopes } from '../services/links'
import { acceptNutritionInvite, declineNutritionInvite, listMyNutritionLinks, listNutritionInvites, NutritionLink, NutritionPermissions, ReceivedNutritionRequest, revokeNutritionLink, setNutritionPermissions } from '../services/nutrition'
import { getMyProfile, listMyMeasurements, Measurement, myMeasurementOps, Profile } from '../services/profile'
import { formatDate, formatDateTime } from '../utils/format'

type Tab = 'measures' | 'personal' | 'links'

/**
 * "Meu perfil" do aluno (v1.1.1). Organizado por frequência de uso:
 *  - topo: identificação e a ficha resumida (peso, altura, objetivo, última atualização) com "Registrar medida";
 *  - abas: C. Minhas medidas (histórico, corrigir, evolução) · A. Informações pessoais · D. Profissionais e permissões.
 * Formulários abrem em diálogo, nunca ficam abertos na página. O aluno é o titular: decide quem vê e quem edita.
 */
export default function MyProfile() {
  const [account, setAccount] = useState<Account | null>(null)
  const [profile, setProfile] = useState<Profile | null>(null)
  const [measurements, setMeasurements] = useState<Measurement[]>([])
  const [requests, setRequests] = useState<ReceivedRequest[]>([])
  const [links, setLinks] = useState<LinkView[]>([])
  // v0.1.1: convites e vínculos de nutrição (mesma conta, finalidade própria).
  const [nutritionInvites, setNutritionInvites] = useState<ReceivedNutritionRequest[]>([])
  const [nutritionLinks, setNutritionLinks] = useState<NutritionLink[]>([])
  const [confirm, confirmDialog] = useConfirm()
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [reloadKey, setReloadKey] = useState(0)
  // v1.1.2: recebe a mensagem de boas-vindas do cadastro (state da navegação).
  const [feedback, setFeedback] = useRouteFeedback()
  const [busy, setBusy] = useState<string | null>(null)
  const [dialog, setDialog] = useState<'register' | 'account' | 'export' | null>(null)
  const [params, setParams] = useSearchParams()
  const tab = (['measures', 'personal', 'links'].includes(params.get('tab') ?? '') ? params.get('tab') : 'measures') as Tab
  const changeTab = (value: Tab) => setParams(value === 'measures' ? {} : { tab: value }, { replace: true })

  useEffect(() => {
    let active = true
    setLoading(true)
    setError('')
    Promise.all([getAccount(), getMyProfile(), listMyMeasurements(), listReceivedRequests(), listMyLinks(), listNutritionInvites(), listMyNutritionLinks()])
      .then(([a, p, m, r, l, ni, nl]) => { if (!active) return; setAccount(a); setProfile(p); setMeasurements(m); setRequests(r); setLinks(l); setNutritionInvites(ni); setNutritionLinks(nl) })
      .catch(err => { if (active) setError(errorMessage(err, 'Não foi possível carregar seu perfil.')) })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [reloadKey])

  /** Depois de registrar/corrigir/descartar: valores atuais e histórico vêm de novo da API. */
  const refreshMeasures = useCallback(async (message?: string) => {
    const [p, m] = await Promise.all([getMyProfile(), listMyMeasurements()])
    setProfile(p)
    setMeasurements(m)
    if (message) setFeedback({ text: message })
  }, [])

  async function respond(request: ReceivedRequest, accept: boolean) {
    if (busy) return
    setBusy(`request-${request.id}`)
    setFeedback(null)
    try {
      if (accept) {
        const link = await acceptLinkRequest(request.id)
        setLinks(current => [link, ...current.filter(item => item.id !== link.id)])
        setFeedback({ text: `Pronto: ${request.personal.name ?? 'o personal'} agora acompanha seus treinos. Suas medidas continuam privadas até você liberar abaixo.` })
        // As permissões do novo vínculo ficam em Profissionais: leva o aluno direto para lá.
        changeTab('links')
      } else {
        await declineLinkRequest(request.id)
        setFeedback({ text: 'Convite recusado.' })
      }
      setRequests(current => current.filter(item => item.id !== request.id))
      notifyLinksChanged()
    } catch (err) {
      // 404/409: o personal cancelou ou já foi respondido em outro aparelho; recarrega a lista real.
      setFeedback({ text: errorMessage(err, 'Não foi possível responder ao convite.'), tone: 'error' })
      listReceivedRequests().then(setRequests).catch(() => undefined)
    } finally {
      setBusy(null)
    }
  }

  async function changePermission(link: LinkView, view: boolean, edit: boolean, anamnesis?: AnamnesisScopes, training?: TrainingScopes, anamnesisHistory?: boolean) {
    if (busy) return
    setBusy(`link-${link.id}`)
    setFeedback(null)
    try {
      const updated = await setLinkPermissions(link.id, view, edit, anamnesis, training, anamnesisHistory)
      setLinks(current => current.map(item => item.id === updated.id ? updated : item))
    } catch (err) {
      setFeedback({ text: errorMessage(err, 'Não foi possível alterar a permissão.'), tone: 'error' })
    } finally {
      setBusy(null)
    }
  }

  /** v0.1.2 — o aluno encerra o vínculo com o personal: acesso revogado na hora; histórico e autoria preservados. */
  async function endTraining(link: LinkView) {
    if (busy) return
    const name = link.personal.name ?? 'este personal'
    if (!await confirm({
      title: `Encerrar vínculo com ${name}?`,
      message: 'O acesso dele aos seus dados termina na hora e todas as permissões são revogadas. Seu histórico continua com você (inclusive os treinos que ele prescreveu, só para consulta e para duplicar). Um novo vínculo só com novo convite, e sem permissões.',
      confirmLabel: 'Encerrar vínculo', tone: 'danger',
    })) return
    setBusy(`link-${link.id}`)
    try {
      await endLink(link.id)
      setLinks(current => current.filter(item => item.id !== link.id))
      setFeedback({ text: `Vínculo com ${name} encerrado. Seu histórico foi preservado.` })
      notifyLinksChanged()
    } catch (err) {
      setFeedback({ text: errorMessage(err, 'Não foi possível encerrar o vínculo.'), tone: 'error' })
    } finally {
      setBusy(null)
    }
  }

  async function respondNutrition(invite: ReceivedNutritionRequest, accept: boolean) {
    if (busy) return
    setBusy(`nrequest-${invite.id}`)
    setFeedback(null)
    try {
      if (accept) {
        const link = await acceptNutritionInvite(invite.id)
        setNutritionLinks(current => [link, ...current.filter(item => item.id !== link.id)])
        setFeedback({ text: `Pronto: ${invite.nutritionist.name ?? 'o nutricionista'} agora acompanha você. Nenhum dado seu é visível até você liberar abaixo.` })
        changeTab('links')
      } else {
        await declineNutritionInvite(invite.id)
        setFeedback({ text: 'Convite recusado.' })
      }
      setNutritionInvites(current => current.filter(item => item.id !== invite.id))
      notifyLinksChanged()
    } catch (err) {
      setFeedback({ text: errorMessage(err, 'Não foi possível responder ao convite.'), tone: 'error' })
      listNutritionInvites().then(setNutritionInvites).catch(() => undefined)
    } finally {
      setBusy(null)
    }
  }

  async function changeNutrition(link: NutritionLink, permissions: NutritionPermissions) {
    if (busy) return
    setBusy(`nlink-${link.id}`)
    setFeedback(null)
    try {
      const updated = await setNutritionPermissions(link.id, permissions)
      setNutritionLinks(current => current.map(item => item.id === updated.id ? updated : item))
    } catch (err) {
      setFeedback({ text: errorMessage(err, 'Não foi possível alterar a permissão.'), tone: 'error' })
    } finally {
      setBusy(null)
    }
  }

  async function endNutrition(link: NutritionLink) {
    if (busy) return
    const name = link.nutritionist.name ?? 'este nutricionista'
    if (!await confirm({ title: `Encerrar vínculo com ${name}?`, message: 'O acesso dele aos seus dados termina na hora. Um novo vínculo só com novo convite, e sem permissões.', confirmLabel: 'Encerrar vínculo', tone: 'danger' })) return
    setBusy(`nlink-${link.id}`)
    try {
      await revokeNutritionLink(link.id)
      setNutritionLinks(current => current.filter(item => item.id !== link.id))
      setFeedback({ text: 'Vínculo encerrado.' })
    } catch (err) {
      setFeedback({ text: errorMessage(err, 'Não foi possível encerrar o vínculo.'), tone: 'error' })
    } finally {
      setBusy(null)
    }
  }

  if (loading && !profile) return <section className="page-section"><StateMessage kind="loading" text="Carregando perfil..." /></section>
  if (error || !profile || !account) return <section className="page-section"><StateMessage kind="error" text={error || 'Perfil indisponível.'} onRetry={() => setReloadKey(key => key + 1)} /></section>

  const sharedWith = links.filter(link => link.canViewMeasurements)

  return <section className="page-section profile-page">
    <header className="profile-hero account-hero">
      <StudentAvatar name={account.name} />
      <div className="profile-hero-copy">
        <h1>{account.name}</h1>
        <small>@{account.username} · Aluno</small>
      </div>
      <button className="icon-button profile-edit" type="button" onClick={() => setDialog('account')} aria-label="Editar informações pessoais"><PencilSimple size={20} /></button>
    </header>
    <FeedbackBanner feedback={feedback} onDismiss={() => setFeedback(null)} />

    {(requests.length + nutritionInvites.length) > 0 && <section className="profile-section" aria-labelledby="requests-title">
      <div className="section-header"><h2 id="requests-title"><Bell size={18} weight="duotone" aria-hidden="true" /> Convites ({requests.length + nutritionInvites.length})</h2></div>
      <ul className="request-list">
        {requests.map(request => <InviteCard key={`p-${request.id}`} name={request.personal.name} username={request.personal.username} role="Personal"
          createdAt={request.createdAt} text="Quer acompanhar seus treinos. Ao aceitar, ele vê só os treinos que ele mesmo prescrever. Seus treinos próprios, histórico anterior, cargas, medidas e anamnese ficam privados até você liberar."
          busy={busy === `request-${request.id}`} disabled={busy !== null} onAccept={() => respond(request, true)} onDecline={() => respond(request, false)} />)}
        {nutritionInvites.map(invite => <InviteCard key={`n-${invite.id}`} name={invite.nutritionist.name} username={invite.nutritionist.username} role="Nutricionista"
          createdAt={invite.createdAt} extra={<small>{registrationText(invite.nutritionist.councilRegistration)}</small>}
          text="Quer acompanhar sua alimentação. Ao aceitar, ele não vê nenhum dado seu até você liberar."
          busy={busy === `nrequest-${invite.id}`} disabled={busy !== null} onAccept={() => respondNutrition(invite, true)} onDecline={() => respondNutrition(invite, false)} />)}
      </ul>
    </section>}

    {/* B. Minha ficha */}
    <section className="profile-section" aria-labelledby="ficha-title">
      <div className="section-header"><h2 id="ficha-title">Minha ficha</h2></div>
      <FichaSummary profile={profile}
        footer={<p className="ficha-access">
          {links.length === 0 ? 'Suas medidas são privadas.' : sharedWith.length === 0 ? 'Nenhum personal vê suas medidas.' : `Visível para ${sharedWith.map(link => link.personal.name ?? 'personal').join(', ')}.`}
          <button className="section-link" type="button" onClick={() => changeTab('links')}>{links.length > 0 ? 'Gerenciar acesso' : 'Profissionais'}</button>
        </p>}
        actions={<>
          <button className="button" type="button" onClick={() => setDialog('register')}><Plus size={18} weight="bold" />Registrar medida</button>
          <button className="button secondary" type="button" onClick={() => setDialog('account')}><PencilSimple size={18} />Editar objetivo</button>
        </>} />
      {/* v0.1.1: entrada discreta para a Nutrição (anamnese e nutricionistas). */}
      <Link className="profile-shortcut" to="/my-nutrition">
        <BowlFood size={18} weight="duotone" aria-hidden="true" />
        <span>Nutrição e anamnese</span>
        <ArrowRight size={16} weight="bold" aria-hidden="true" />
      </Link>
    </section>

    <div className="detail-tabs"><Segmented label="Seções do perfil" value={tab} onChange={changeTab} options={[
      { value: 'measures', label: 'Medidas' },
      { value: 'personal', label: 'Dados pessoais' },
      { value: 'links', label: 'Profissionais', count: (links.length + nutritionLinks.length) || undefined },
    ]} /></div>

    {/* C. Minhas medidas */}
    {tab === 'measures' && <section className="profile-section">
      <SectionHeader title="Minhas medidas" action={<button className="section-link" type="button" onClick={() => setDialog('register')}>Registrar</button>} />
      <WeightTrend items={measurements} footer={<Link className="section-link" to="/my-evolution"><ChartLineUp size={15} weight="bold" aria-hidden="true" />Ver evolução completa</Link>} />
      <MeasurementHistory items={measurements} ownerId={profile.userId} ownerLabel="por você" ops={myMeasurementOps} onChanged={refreshMeasures} />
      <p className="field-hint">Digitou errado? Use <b>Corrigir</b> no registro: o valor é atualizado sem criar outro ponto no gráfico, e o valor anterior fica no histórico de alterações.</p>
    </section>}

    {/* A. Informações pessoais */}
    {tab === 'personal' && <section className="profile-section">
      <SectionHeader title="Informações pessoais" action={<button className="section-link" type="button" onClick={() => setDialog('account')}>Editar</button>} />
      <AccountDetails account={account} profile={profile} />
      <div className="export-card">
        <h3>Meus dados</h3>
        <p className="field-hint">Baixe uma cópia em JSON de tudo o que é seu no StepUp: perfil, medidas, anamnese, treinos, execuções com séries e cargas, correções e permissões. Serve para consulta e portabilidade; não é um backup para restaurar no app.</p>
        <button className="button secondary" type="button" onClick={() => setDialog('export')}><DownloadSimple size={18} weight="bold" />Exportar meus dados</button>
      </div>
    </section>}

    {/* D. Profissionais e permissões */}
    {tab === 'links' && <section className="profile-section" aria-labelledby="links-title">
      <div className="section-header"><h2 id="links-title">Profissionais e permissões</h2></div>
      {links.length === 0 && nutritionLinks.length === 0
        ? <div className="side-empty"><UsersThree size={22} weight="duotone" aria-hidden="true" /><p>Nenhum profissional vinculado. Quando um personal ou nutricionista enviar um convite para @{account.username}, ele aparece no topo desta página.</p></div>
        : <ul className="link-list">
            {links.map(link => {
              const name = link.personal.name ?? 'Personal'
              const saving = busy === `link-${link.id}`
              return <li key={link.id} className="link-card" aria-busy={saving}>
                <div className="link-head">
                  <StudentAvatar name={name} />
                  <div><strong>{name}</strong><small>@{link.personal.username} · {link.origin === 'CREATED' ? 'criou sua conta' : 'vinculado por convite'} em {formatDate(link.since)}</small></div>
                  {saving && <span className="spinner" aria-hidden="true" />}
                </div>
                <div className="permission-row">
                  <label className="switch">
                    <input type="checkbox" role="switch" checked={link.canViewMeasurements} disabled={busy !== null}
                      onChange={event => changePermission(link, event.target.checked, event.target.checked && link.canEditMeasurements)} />
                    <span className="switch-track" aria-hidden="true" />
                    <span>Ver minhas medidas<small>Peso, altura, objetivo e gráfico de peso.</small></span>
                  </label>
                  <label className="switch">
                    <input type="checkbox" role="switch" checked={link.canEditMeasurements} disabled={busy !== null || !link.canViewMeasurements}
                      onChange={event => changePermission(link, link.canViewMeasurements, event.target.checked)} />
                    <span className="switch-track" aria-hidden="true" />
                    <span>Registrar e corrigir medidas<small>{link.canViewMeasurements ? 'Cada registro ou correção dele aparece no histórico com o nome dele.' : 'Libere a visualização primeiro.'}</small></span>
                  </label>
                </div>
                <TrainingSwitches link={link} disabled={busy !== null}
                  onChange={next => changePermission(link, link.canViewMeasurements, link.canEditMeasurements, undefined, next)} />
                <ScopeSwitches value={link.anamnesis} disabled={busy !== null}
                  onChange={next => changePermission(link, link.canViewMeasurements, link.canEditMeasurements, next)} />
                <div className="permission-row">
                  <label className="switch">
                    <input type="checkbox" role="switch" checked={Boolean(link.anamnesisHistory)} disabled={busy !== null}
                      onChange={event => changePermission(link, link.canViewMeasurements, link.canEditMeasurements, undefined, undefined, event.target.checked)} />
                    <span className="switch-track" aria-hidden="true" />
                    <span>Versões anteriores da anamnese<small>Só das partes da anamnese já liberadas acima.</small></span>
                  </label>
                </div>
                {link.permissionsUpdatedAt && <small className="field-hint">Permissões alteradas em {formatDateTime(link.permissionsUpdatedAt)}{link.permissionsUpdatedByName ? ` por ${link.permissionsUpdatedByName}` : ''}.</small>}
                <button className="button secondary danger-text link-end" type="button" onClick={() => endTraining(link)} disabled={busy !== null}>Encerrar vínculo</button>
              </li>
            })}
          </ul>}
      {nutritionLinks.length > 0 && <ul className="link-list">
        {nutritionLinks.map(link => {
          const name = link.nutritionist.name ?? 'Nutricionista'
          const saving = busy === `nlink-${link.id}`
          const { permissions } = link
          return <li key={`n-${link.id}`} className="link-card" aria-busy={saving}>
            <div className="link-head">
              <StudentAvatar name={name} />
              <div><strong>{name}</strong><small>Nutricionista · @{link.nutritionist.username} · desde {formatDate(link.since)}</small></div>
              {saving && <span className="spinner" aria-hidden="true" />}
            </div>
            <div className="permission-row">
              <label className="switch">
                <input type="checkbox" role="switch" checked={permissions.canViewMeasurements} disabled={busy !== null}
                  onChange={event => changeNutrition(link, { ...permissions, canViewMeasurements: event.target.checked })} />
                <span className="switch-track" aria-hidden="true" />
                <span>Ver minhas medidas<small>Peso, altura, idade e objetivo da ficha. Só leitura.</small></span>
              </label>
            </div>
            <ScopeSwitches value={permissions.anamnesis} disabled={busy !== null}
              onChange={next => changeNutrition(link, { ...permissions, anamnesis: next })} />
            {link.permissionsUpdatedAt && <small className="field-hint">Permissões alteradas em {formatDateTime(link.permissionsUpdatedAt)}{link.permissionsUpdatedByName ? ` por ${link.permissionsUpdatedByName}` : ''}.</small>}
            <button className="button secondary danger-text link-end" type="button" onClick={() => endNutrition(link)} disabled={busy !== null}>Encerrar vínculo</button>
          </li>
        })}
      </ul>}
      <p className="field-hint link-hint"><UserPlus size={14} weight="bold" aria-hidden="true" /> Cada personal vê os treinos que ele prescreveu e as conclusões deles. Seus treinos próprios, o histórico completo, cargas e métricas, medidas e cada parte da anamnese só com a sua permissão, profissional por profissional. Nutricionistas não veem seus treinos. Seus dados continuam seus se o vínculo terminar.</p>
    </section>}

    {dialog === 'register' && <MeasurementDialog initial={{ kind: 'register' }} ops={myMeasurementOps} onClose={() => setDialog(null)} onDone={message => refreshMeasures(message)} />}
    {dialog === 'account' && <AccountDialog account={account} profile={profile} onClose={() => setDialog(null)}
      onSaved={(nextAccount, nextProfile) => { setAccount(nextAccount); if (nextProfile) setProfile(nextProfile); setFeedback({ text: 'Dados atualizados.' }) }} />}
    {dialog === 'export' && <ExportDialog onClose={() => setDialog(null)} onDone={() => { setDialog(null); setFeedback({ text: 'Arquivo gerado. Guarde em local seguro.' }) }} />}
    {confirmDialog}
  </section>
}

/** v0.1.2 — dados de treino por personal (tudo desligado por padrão, inclusive em vínculos antigos). */
function TrainingSwitches({ link, disabled, onChange }: { link: LinkView; disabled: boolean; onChange: (next: TrainingScopes) => void }) {
  const value = link.training ?? NO_TRAINING_SCOPES
  const items: { key: keyof TrainingScopes; label: string; hint: string }[] = [
    { key: 'independentWorkouts', label: 'Ver meus treinos próprios', hint: 'Treinos que você criou. Só leitura: ele nunca edita.' },
    { key: 'history', label: 'Ver meu histórico completo', hint: 'Todas as sessões, inclusive anteriores ao vínculo e de treinos próprios.' },
    { key: 'metrics', label: 'Ver cargas e métricas', hint: 'Evolução, cargas, volume e frequência de todos os seus treinos.' },
  ]
  return <fieldset className="permission-row permission-group" disabled={disabled}>
    <legend>Treinos</legend>
    {items.map(item => <label className="switch" key={item.key}>
      <input type="checkbox" role="switch" checked={value[item.key]} onChange={event => onChange({ ...value, [item.key]: event.target.checked })} />
      <span className="switch-track" aria-hidden="true" />
      <span>{item.label}<small>{item.hint}</small></span>
    </label>)}
  </fieldset>
}

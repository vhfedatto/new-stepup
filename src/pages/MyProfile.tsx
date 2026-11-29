import { Bell, ChartLineUp, Check, PencilSimple, Plus, UserPlus, UsersThree, X } from '@phosphor-icons/react'
import { useCallback, useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import FeedbackBanner, { Feedback } from '../components/FeedbackBanner'
import { AccountDetails, AccountDialog } from '../components/profile/AccountParts'
import { FichaSummary, MeasurementDialog, MeasurementHistory, WeightTrend } from '../components/profile/ProfileParts'
import SectionHeader from '../components/SectionHeader'
import Segmented from '../components/Segmented'
import StateMessage from '../components/StateMessage'
import StudentAvatar from '../components/StudentAvatar'
import { Account, getAccount } from '../services/account'
import { errorMessage } from '../services/api'
import { acceptLinkRequest, declineLinkRequest, LinkView, listMyLinks, listReceivedRequests, notifyLinksChanged, ReceivedRequest, setLinkPermissions } from '../services/links'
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
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [reloadKey, setReloadKey] = useState(0)
  const [feedback, setFeedback] = useState<Feedback | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [dialog, setDialog] = useState<'register' | 'account' | null>(null)
  const [params, setParams] = useSearchParams()
  const tab = (['measures', 'personal', 'links'].includes(params.get('tab') ?? '') ? params.get('tab') : 'measures') as Tab
  const changeTab = (value: Tab) => setParams(value === 'measures' ? {} : { tab: value }, { replace: true })

  useEffect(() => {
    let active = true
    setLoading(true)
    setError('')
    Promise.all([getAccount(), getMyProfile(), listMyMeasurements(), listReceivedRequests(), listMyLinks()])
      .then(([a, p, m, r, l]) => { if (!active) return; setAccount(a); setProfile(p); setMeasurements(m); setRequests(r); setLinks(l) })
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

  async function changePermission(link: LinkView, view: boolean, edit: boolean) {
    if (busy) return
    setBusy(`link-${link.id}`)
    setFeedback(null)
    try {
      const updated = await setLinkPermissions(link.id, view, edit)
      setLinks(current => current.map(item => item.id === updated.id ? updated : item))
    } catch (err) {
      setFeedback({ text: errorMessage(err, 'Não foi possível alterar a permissão.'), tone: 'error' })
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

    {requests.length > 0 && <section className="profile-section" aria-labelledby="requests-title">
      <div className="section-header"><h2 id="requests-title"><Bell size={18} weight="duotone" aria-hidden="true" /> Convites de personais ({requests.length})</h2></div>
      <ul className="request-list">
        {requests.map(request => <li key={request.id} className="request-card">
          <StudentAvatar name={request.personal.name ?? '?'} />
          <div className="request-copy">
            <strong>{request.personal.name}</strong>
            <small>@{request.personal.username} · enviado em {formatDate(request.createdAt)}</small>
            <p>Quer acompanhar seus treinos. Ao aceitar, ele vê seus treinos e conclusões; medidas só se você liberar.</p>
          </div>
          <div className="request-actions">
            <button className="button secondary" type="button" onClick={() => respond(request, false)} disabled={busy !== null}><X size={17} weight="bold" />Recusar</button>
            <button className="button" type="button" onClick={() => respond(request, true)} disabled={busy !== null} aria-busy={busy === `request-${request.id}`}>
              {busy === `request-${request.id}` ? <span className="spinner" aria-hidden="true" /> : <Check size={17} weight="bold" />}Aceitar
            </button>
          </div>
        </li>)}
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
    </section>

    <div className="detail-tabs"><Segmented label="Seções do perfil" value={tab} onChange={changeTab} options={[
      { value: 'measures', label: 'Medidas' },
      { value: 'personal', label: 'Dados pessoais' },
      { value: 'links', label: 'Profissionais', count: links.length || undefined },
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
    </section>}

    {/* D. Profissionais e permissões */}
    {tab === 'links' && <section className="profile-section" aria-labelledby="links-title">
      <div className="section-header"><h2 id="links-title">Profissionais e permissões</h2></div>
      {links.length === 0
        ? <div className="side-empty"><UsersThree size={22} weight="duotone" aria-hidden="true" /><p>Nenhum personal vinculado. Quando um personal enviar um convite para @{account.username}, ele aparece no topo desta página.</p></div>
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
                {link.permissionsUpdatedAt && <small className="field-hint">Permissões alteradas em {formatDateTime(link.permissionsUpdatedAt)}{link.permissionsUpdatedByName ? ` por ${link.permissionsUpdatedByName}` : ''}.</small>}
              </li>
            })}
          </ul>}
      <p className="field-hint link-hint"><UserPlus size={14} weight="bold" aria-hidden="true" /> Treinos e conclusões são sempre visíveis para os personais vinculados; as medidas, só com a sua permissão.</p>
    </section>}

    {dialog === 'register' && <MeasurementDialog initial={{ kind: 'register' }} ops={myMeasurementOps} onClose={() => setDialog(null)} onDone={message => refreshMeasures(message)} />}
    {dialog === 'account' && <AccountDialog account={account} profile={profile} onClose={() => setDialog(null)}
      onSaved={(nextAccount, nextProfile) => { setAccount(nextAccount); if (nextProfile) setProfile(nextProfile); setFeedback({ text: 'Dados atualizados.' }) }} />}
  </section>
}

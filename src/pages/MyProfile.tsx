import { Bell, Check, UserPlus, UsersThree, X } from '@phosphor-icons/react'
import { useCallback, useEffect, useState } from 'react'
import FeedbackBanner, { Feedback } from '../components/FeedbackBanner'
import { FichaStatus, MeasurementForm, MeasurementHistory, ProfileForm, ProfileSummary } from '../components/profile/ProfileParts'
import SectionHeader from '../components/SectionHeader'
import StateMessage from '../components/StateMessage'
import StudentAvatar from '../components/StudentAvatar'
import { errorMessage } from '../services/api'
import { acceptLinkRequest, declineLinkRequest, LinkView, listMyLinks, listReceivedRequests, notifyLinksChanged, ReceivedRequest, setLinkPermissions } from '../services/links'
import { addMyMeasurement, getMyProfile, listMyMeasurements, Measurement, Profile, updateMyProfile } from '../services/profile'
import { formatDate, formatDateTime } from '../utils/format'

/**
 * Perfil do aluno (v0.1.8): ficha física, histórico de medidas, convites de personais e
 * permissões de cada vínculo. O aluno é o titular dos dados: decide quem vê e quem edita.
 */
export default function MyProfile() {
  const [profile, setProfile] = useState<Profile | null>(null)
  const [measurements, setMeasurements] = useState<Measurement[]>([])
  const [requests, setRequests] = useState<ReceivedRequest[]>([])
  const [links, setLinks] = useState<LinkView[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [reloadKey, setReloadKey] = useState(0)
  const [feedback, setFeedback] = useState<Feedback | null>(null)
  const [busy, setBusy] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    setLoading(true)
    setError('')
    Promise.all([getMyProfile(), listMyMeasurements(), listReceivedRequests(), listMyLinks()])
      .then(([p, m, r, l]) => { if (!active) return; setProfile(p); setMeasurements(m); setRequests(r); setLinks(l) })
      .catch(err => { if (active) setError(errorMessage(err, 'Não foi possível carregar seu perfil.')) })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [reloadKey])

  const refreshMeasures = useCallback(async () => {
    const [p, m] = await Promise.all([getMyProfile(), listMyMeasurements()])
    setProfile(p)
    setMeasurements(m)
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
  if (error || !profile) return <section className="page-section"><StateMessage kind="error" text={error || 'Perfil indisponível.'} onRetry={() => setReloadKey(key => key + 1)} /></section>

  return <section className="page-section profile-page">
    <header className="profile-hero">
      <StudentAvatar name={profile.name} />
      <div className="profile-hero-copy">
        <h1>{profile.name}</h1>
        <small>@{profile.username} · personais encontram você por este @</small>
      </div>
    </header>
    <FeedbackBanner feedback={feedback} onDismiss={() => setFeedback(null)} />

    {requests.length > 0 && <section className="home-section" aria-labelledby="requests-title">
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

    <section className="home-section evo-card">
      <SectionHeader title="Ficha" />
      <ProfileSummary profile={profile} />
      <FichaStatus profile={profile} measurements={measurements} ownerId={profile.userId} ownerLabel="por você" />
      {links.length > 0 && <p className="ficha-access">
        <span>Acesso às medidas:</span>
        {links.map(link => <span key={link.id} className={`chip${link.canEditMeasurements ? ' chip-done' : link.canViewMeasurements ? '' : ' chip-muted'}`}>
          {link.personal.name ?? 'Personal'} · {link.canEditMeasurements ? 'vê e registra' : link.canViewMeasurements ? 'só vê' : 'sem acesso'}
        </span>)}
        <a className="section-link" href="#links-title">Alterar</a>
      </p>}
      <ProfileForm idPrefix="me" profile={profile} onSave={async data => { setProfile(await updateMyProfile(data)) }} />
    </section>

    <section className="home-section evo-card">
      <SectionHeader title="Medidas" />
      <MeasurementForm idPrefix="me-measure" onSubmit={async (data, key) => { await addMyMeasurement(data, key); await refreshMeasures() }} />
      <MeasurementHistory items={measurements} ownerId={profile.userId} ownerLabel="por você" />
    </section>

    <section className="home-section evo-card" aria-labelledby="links-title">
      <div className="section-header"><h2 id="links-title">Personais e permissões</h2></div>
      {links.length === 0
        ? <div className="side-empty"><UsersThree size={22} weight="duotone" aria-hidden="true" /><p>Nenhum personal vinculado. Quando um personal enviar um convite para @{profile.username}, ele aparece aqui.</p></div>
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
                    <span>Registrar e editar medidas<small>{link.canViewMeasurements ? 'Cada registro dele aparece no histórico com o nome dele.' : 'Libere a visualização primeiro.'}</small></span>
                  </label>
                </div>
                {link.permissionsUpdatedAt && <small className="field-hint">Permissões alteradas em {formatDateTime(link.permissionsUpdatedAt)}{link.permissionsUpdatedByName ? ` por ${link.permissionsUpdatedByName}` : ''}.</small>}
              </li>
            })}
          </ul>}
      <p className="field-hint link-hint"><UserPlus size={14} weight="bold" aria-hidden="true" /> Treinos e conclusões são sempre visíveis para os personais vinculados; as medidas, só com a sua permissão.</p>
    </section>
  </section>
}

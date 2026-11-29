import { IdentificationCard, PencilSimple } from '@phosphor-icons/react'
import { FormEvent, useEffect, useState } from 'react'
import FeedbackBanner, { Feedback } from '../../components/FeedbackBanner'
import FormDialog from '../../components/FormDialog'
import { AccountDetails, AccountDialog } from '../../components/profile/AccountParts'
import SectionHeader from '../../components/SectionHeader'
import StateMessage from '../../components/StateMessage'
import StudentAvatar from '../../components/StudentAvatar'
import SubmitButton from '../../components/SubmitButton'
import { Account, getAccount } from '../../services/account'
import { ApiError, errorMessage } from '../../services/api'
import { getNutritionistProfile, NutritionistProfile, updateNutritionistProfile } from '../../services/nutrition'

const REGISTRATION = /^[\p{L}0-9 ./-]*$/u

function ProfessionalDialog({ profile, onSaved, onClose }: { profile: NutritionistProfile; onSaved: (next: NutritionistProfile) => void; onClose: () => void }) {
  const [registration, setRegistration] = useState(profile.councilRegistration ?? '')
  const [about, setAbout] = useState(profile.about ?? '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (busy) return
    if (!REGISTRATION.test(registration)) { setError('Use letras, números, espaço, ponto, barra ou hífen no registro.'); return }
    setBusy(true)
    setError('')
    try {
      onSaved(await updateNutritionistProfile({ councilRegistration: registration.trim() || null, about: about.trim() || null }))
      onClose()
    } catch (err) {
      setError(err instanceof ApiError && err.status === 400 ? 'Revise os campos.' : errorMessage(err, 'Não foi possível salvar.'))
      setBusy(false)
    }
  }

  return <FormDialog title="Identificação profissional" onClose={onClose} busy={busy}
    description="O registro é informado por você e aparece para o aluno como autodeclarado. O StepUp ainda não verifica registros junto aos conselhos.">
    <form className="dialog-form" onSubmit={submit} noValidate>
      <div className="field">
        <label htmlFor="np-registration">Registro profissional <span className="optional">opcional</span></label>
        <input id="np-registration" value={registration} maxLength={30} placeholder="Ex.: CRN-3 12345" onChange={event => setRegistration(event.target.value)} disabled={busy} />
      </div>
      <div className="field">
        <label htmlFor="np-about">Sobre você <span className="optional">opcional</span></label>
        <textarea id="np-about" value={about} maxLength={280} rows={3} onChange={event => setAbout(event.target.value)} disabled={busy} />
        <small className="field-hint">{about.length}/280</small>
      </div>
      {error && <p className="form-error" role="alert">{error}</p>}
      <div className="dialog-actions">
        <button className="button secondary" type="button" onClick={onClose} disabled={busy}>Cancelar</button>
        <SubmitButton busy={busy} label="Salvar" busyLabel="Salvando..." />
      </div>
    </form>
  </FormDialog>
}

/** "Meu perfil" do nutricionista (v1.2.0 / v0.1.1): conta (PUT /account) + identificação profissional. */
export default function NutritionistProfilePage() {
  const [account, setAccount] = useState<Account | null>(null)
  const [profile, setProfile] = useState<NutritionistProfile | null>(null)
  const [error, setError] = useState('')
  const [reloadKey, setReloadKey] = useState(0)
  const [dialog, setDialog] = useState<'account' | 'professional' | null>(null)
  const [feedback, setFeedback] = useState<Feedback | null>(null)

  useEffect(() => {
    let active = true
    setError('')
    Promise.all([getAccount(), getNutritionistProfile()])
      .then(([a, p]) => { if (active) { setAccount(a); setProfile(p) } })
      .catch(err => { if (active) setError(errorMessage(err, 'Não foi possível carregar seu perfil.')) })
    return () => { active = false }
  }, [reloadKey])

  if (error) return <section className="page-section"><StateMessage kind="error" text={error} onRetry={() => setReloadKey(key => key + 1)} /></section>
  if (!account || !profile) return <section className="page-section"><StateMessage kind="loading" text="Carregando perfil..." /></section>

  return <section className="page-section profile-page">
    <header className="profile-hero account-hero">
      <StudentAvatar name={account.name} />
      <div className="profile-hero-copy">
        <h1>{account.name}</h1>
        <small>@{account.username} · Nutricionista</small>
      </div>
      <button className="icon-button profile-edit" type="button" onClick={() => setDialog('account')} aria-label="Editar perfil"><PencilSimple size={20} /></button>
    </header>
    <FeedbackBanner feedback={feedback} onDismiss={() => setFeedback(null)} />

    <section className="profile-section">
      <SectionHeader title="Identificação profissional" action={<button className="section-link" type="button" onClick={() => setDialog('professional')}>Editar</button>} />
      <dl className="account-details">
        <div><dt>Registro</dt><dd>{profile.councilRegistration ?? 'Não informado'}<small><IdentificationCard size={13} weight="bold" aria-hidden="true" /> Autodeclarado. Não verificado pelo StepUp.</small></dd></div>
        <div><dt>Sobre</dt><dd>{profile.about ?? 'Não informado'}</dd></div>
      </dl>
    </section>

    <section className="profile-section">
      <SectionHeader title="Dados da conta" action={<button className="section-link" type="button" onClick={() => setDialog('account')}>Editar</button>} />
      <AccountDetails account={account} />
    </section>

    {dialog === 'account' && <AccountDialog account={account} onClose={() => setDialog(null)}
      onSaved={next => { setAccount(next); setProfile(current => current && { ...current, name: next.name, username: next.username }); setFeedback({ text: 'Perfil atualizado.' }) }} />}
    {dialog === 'professional' && <ProfessionalDialog profile={profile} onClose={() => setDialog(null)}
      onSaved={next => { setProfile(next); setFeedback({ text: 'Identificação profissional salva.' }) }} />}
  </section>
}

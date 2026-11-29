import { ClipboardText, PencilSimple, UsersThree } from '@phosphor-icons/react'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import FeedbackBanner, { Feedback } from '../components/FeedbackBanner'
import { AccountDetails, AccountDialog } from '../components/profile/AccountParts'
import SectionHeader from '../components/SectionHeader'
import StateMessage from '../components/StateMessage'
import StudentAvatar from '../components/StudentAvatar'
import { Account, getAccount } from '../services/account'
import { errorMessage } from '../services/api'

/**
 * "Meu perfil" do personal (v1.1.1): dados da conta e um resumo REAL (contagens das mesmas regras das listas).
 * Não há campos profissionais no cadastro atual, então nenhum é exibido nem exigido. Avatar por iniciais.
 */
export default function PersonalProfile() {
  const [account, setAccount] = useState<Account | null>(null)
  const [error, setError] = useState('')
  const [reloadKey, setReloadKey] = useState(0)
  const [editing, setEditing] = useState(false)
  const [feedback, setFeedback] = useState<Feedback | null>(null)

  useEffect(() => {
    let active = true
    setError('')
    getAccount()
      .then(result => { if (active) setAccount(result) })
      .catch(err => { if (active) setError(errorMessage(err, 'Não foi possível carregar seu perfil.')) })
    return () => { active = false }
  }, [reloadKey])

  if (error) return <section className="page-section"><StateMessage kind="error" text={error} onRetry={() => setReloadKey(key => key + 1)} /></section>
  if (!account) return <section className="page-section"><StateMessage kind="loading" text="Carregando perfil..." /></section>

  const summary = account.summary
  return <section className="page-section profile-page">
    <header className="profile-hero account-hero">
      <StudentAvatar name={account.name} />
      <div className="profile-hero-copy">
        <h1>{account.name}</h1>
        <small>@{account.username} · Personal Trainer</small>
      </div>
      <button className="icon-button profile-edit" type="button" onClick={() => setEditing(true)} aria-label="Editar perfil"><PencilSimple size={20} /></button>
    </header>
    <FeedbackBanner feedback={feedback} onDismiss={() => setFeedback(null)} />

    {summary && <ul className="account-summary" aria-label="Resumo">
      <li><Link to="/students"><span><UsersThree size={18} weight="duotone" aria-hidden="true" />Alunos vinculados</span><strong>{summary.activeStudents}</strong></Link></li>
      <li><Link to="/workouts"><span><ClipboardText size={18} weight="duotone" aria-hidden="true" />Treinos ativos</span><strong>{summary.activeWorkouts}</strong></Link></li>
    </ul>}

    <section className="profile-section">
      <SectionHeader title="Dados da conta" action={<button className="section-link" type="button" onClick={() => setEditing(true)}>Editar</button>} />
      <AccountDetails account={account} />
    </section>

    {editing && <AccountDialog account={account} onClose={() => setEditing(false)}
      onSaved={next => { setAccount(next); setFeedback({ text: 'Perfil atualizado.' }) }} />}
  </section>
}

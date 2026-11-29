import { ArrowRight, At, Clock, IdentificationCard, Notebook, UsersThree } from '@phosphor-icons/react'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import SectionHeader from '../../components/SectionHeader'
import StateMessage from '../../components/StateMessage'
import StudentAvatar from '../../components/StudentAvatar'
import { STATUS_LABEL } from '../../services/anamnesis'
import { SentRequest } from '../../services/links'
import { Client, getNutritionistProfile, listClients, listNutritionSentRequests, NutritionistProfile } from '../../services/nutrition'
import { getSession } from '../../services/session'
import { formatDate } from '../../utils/format'

const today = new Intl.DateTimeFormat('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date())
export const hasSharedAnamnesis = (client: Client) => client.anamnesisStatus === 'COMPLETED' || client.anamnesisStatus === 'UPDATED'

/**
 * Início do nutricionista (v1.2.0 / v0.1.1): só dados reais — alunos vinculados, convites pendentes e
 * anamneses que os alunos liberaram. Sem métricas inventadas e sem prescrição (fora do escopo desta versão).
 */
export default function NutritionHome() {
  const [clients, setClients] = useState<Client[] | null>(null)
  const [sent, setSent] = useState<SentRequest[]>([])
  const [profile, setProfile] = useState<NutritionistProfile | null>(null)
  const [error, setError] = useState(false)
  const [reloadKey, setReloadKey] = useState(0)
  const firstName = getSession()?.user.name.split(' ')[0] ?? ''

  useEffect(() => {
    let active = true
    setError(false)
    Promise.all([listClients(), listNutritionSentRequests(), getNutritionistProfile()])
      .then(([c, s, p]) => { if (!active) return; setClients(c); setSent(s); setProfile(p) })
      .catch(() => { if (active) setError(true) })
    return () => { active = false }
  }, [reloadKey])

  const loading = clients === null && !error
  const pending = sent.filter(request => request.status === 'PENDING')
  const shared = (clients ?? []).filter(hasSharedAnamnesis)
  const count = (value: number) => (loading ? '–' : value)

  return <section className="home-page dashboard">
    <header className="dash-hero">
      <svg className="hero-steps" viewBox="0 0 160 120" aria-hidden="true" focusable="false">
        <path d="M10 112H48V84H86V56H124V28" />
        <circle cx="142" cy="16" r="9" />
      </svg>
      <p className="hero-eyebrow">{today}</p>
      <h1>Olá, {firstName}</h1>
      <nav className="dash-stats" aria-label="Resumo">
        <Link to="/nutrition/clients"><strong>{count(clients?.length ?? 0)}</strong><span>alunos</span></Link>
        <Link to="/nutrition/anamneses"><strong>{count(shared.length)}</strong><span>anamneses liberadas</span></Link>
        <Link to="/nutrition/clients/link"><strong>{count(pending.length)}</strong><span>convites pendentes</span></Link>
      </nav>
      <div className="dash-actions">
        <Link className="button hero-button" to="/nutrition/clients/link"><At size={20} weight="bold" />Vincular aluno</Link>
        <Link className="button hero-button ghost" to="/nutrition/anamneses"><Notebook size={20} weight="bold" />Anamneses</Link>
      </div>
    </header>

    {error && <div className="home-section"><StateMessage kind="error" text="Não foi possível carregar seus dados agora." onRetry={() => setReloadKey(key => key + 1)} /></div>}

    {profile && !profile.councilRegistration && <Link className="home-section profile-shortcut" to="/nutrition/profile">
      <IdentificationCard size={18} weight="duotone" aria-hidden="true" />
      <span>Informe seu registro profissional no perfil. Ele aparece para o aluno como autodeclarado.</span>
      <ArrowRight size={16} weight="bold" aria-hidden="true" />
    </Link>}

    {!error && <div className="home-layout">
      <section className="home-section home-primary-column">
        <SectionHeader title="Alunos" action={<Link className="section-link" to="/nutrition/clients">Ver todos <ArrowRight size={16} /></Link>} />
        {loading && <StateMessage kind="loading" text="Carregando alunos..." rows={2} />}
        {!loading && clients?.length === 0 && <div className="side-empty"><UsersThree size={22} weight="duotone" aria-hidden="true" /><p>Nenhum aluno vinculado. <Link className="inline-link" to="/nutrition/clients/link">Enviar convite por @</Link></p></div>}
        {!loading && (clients?.length ?? 0) > 0 && <ul className="client-list">
          {clients!.slice(0, 6).map(client => <li key={client.id}>
            <Link className="client-row" to={`/nutrition/clients/${client.id}`}>
              <StudentAvatar name={client.student.name ?? '?'} />
              <span className="client-copy"><strong>{client.student.name}</strong><small>@{client.student.username} · desde {formatDate(client.since)}</small></span>
              {client.anamnesisStatus && <span className={`chip status-${client.anamnesisStatus.toLowerCase()}`}>{STATUS_LABEL[client.anamnesisStatus]}</span>}
            </Link>
          </li>)}
        </ul>}
      </section>

      <section className="home-section home-secondary-column">
        <SectionHeader title="Convites pendentes" action={<Link className="section-link" to="/nutrition/clients/link">Convites <ArrowRight size={16} /></Link>} />
        {!loading && pending.length === 0 && <div className="side-empty"><Clock size={22} weight="duotone" aria-hidden="true" /><p>Nenhum convite aguardando resposta.</p></div>}
        {pending.length > 0 && <ul className="client-list">
          {pending.slice(0, 5).map(request => <li key={request.id} className="client-row static">
            <StudentAvatar name={request.student.name ?? request.student.username ?? '?'} />
            <span className="client-copy"><strong>{request.student.name ?? `@${request.student.username}`}</strong><small>enviado em {formatDate(request.createdAt)}</small></span>
            <span className="chip chip-warning">Aguardando</span>
          </li>)}
        </ul>}
      </section>
    </div>}
  </section>
}

import { At, LockSimple, UsersThree } from '@phosphor-icons/react'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import FeedbackBanner, { useRouteFeedback } from '../../components/FeedbackBanner'
import PageHeader from '../../components/PageHeader'
import SearchField from '../../components/SearchField'
import StateMessage from '../../components/StateMessage'
import StudentAvatar from '../../components/StudentAvatar'
import { STATUS_LABEL } from '../../services/anamnesis'
import { errorMessage } from '../../services/api'
import { Client, listClients, NutritionPermissions } from '../../services/nutrition'
import { formatDate } from '../../utils/format'

/** Rótulos do que o aluno liberou a este nutricionista (dados reais do vínculo). */
export function grantedLabels(permissions: NutritionPermissions) {
  const { canViewMeasurements, anamnesis } = permissions
  return [canViewMeasurements && 'Medidas', anamnesis.nutrition && 'Alimentação', anamnesis.activity && 'Atividade', anamnesis.health && 'Saúde'].filter(Boolean) as string[]
}

/** Alunos vinculados ao nutricionista (v1.2.0 / v0.1.1). */
export default function NutritionClients({ onlyAnamnesis = false }: { onlyAnamnesis?: boolean }) {
  const [clients, setClients] = useState<Client[] | null>(null)
  const [error, setError] = useState('')
  const [reloadKey, setReloadKey] = useState(0)
  const [query, setQuery] = useState('')
  const [feedback, setFeedback] = useRouteFeedback()

  useEffect(() => {
    let active = true
    setError('')
    listClients().then(result => { if (active) setClients(result) })
      .catch(err => { if (active) setError(errorMessage(err, 'Não foi possível carregar os alunos.')) })
    return () => { active = false }
  }, [reloadKey])

  const base = (clients ?? []).filter(client => !onlyAnamnesis || client.anamnesisStatus !== null)
  const needle = query.trim().toLowerCase()
  const visible = base.filter(client => !needle || `${client.student.name} ${client.student.username}`.toLowerCase().includes(needle))

  return <section className="students-page">
    <PageHeader title={onlyAnamnesis ? 'Anamneses' : 'Alunos'} action={!onlyAnamnesis && <Link className="button" to="/nutrition/clients/link"><At size={19} weight="bold" /><span>Vincular por @</span></Link>} />
    <FeedbackBanner feedback={feedback} onDismiss={() => setFeedback(null)} />
    {onlyAnamnesis && <p className="page-intro">Anamneses que os alunos liberaram para você. Cada aluno decide quais partes compartilhar.</p>}
    {error && <StateMessage kind="error" text={error} onRetry={() => setReloadKey(key => key + 1)} />}
    {!error && clients === null && <StateMessage kind="loading" text="Carregando..." />}
    {!error && clients !== null && base.length === 0 && (onlyAnamnesis
      ? <StateMessage kind="empty" icon={<LockSimple size={26} weight="duotone" />} title="Nenhuma anamnese liberada" text="Quando um aluno vinculado liberar uma parte da anamnese para você, ela aparece aqui." />
      : <StateMessage kind="empty" icon={<UsersThree size={26} weight="duotone" />} title="Nenhum aluno vinculado" text="Envie um convite para o @username do aluno. O vínculo só existe depois que ele aceitar." action={<Link className="button" to="/nutrition/clients/link"><At size={18} weight="bold" />Vincular por @</Link>} />)}
    {!error && base.length > 0 && <>
      {base.length > 3 && <SearchField value={query} onChange={setQuery} label="Buscar aluno" placeholder="Buscar por nome ou @" />}
      {visible.length === 0
        ? <p className="inline-state">Nenhum aluno encontrado para “{query}”.</p>
        : <ul className="client-list">
          {visible.map(client => {
            const granted = grantedLabels(client.permissions)
            return <li key={client.id}>
              <Link className="client-row" to={`/nutrition/clients/${client.id}${onlyAnamnesis ? '?view=anamnese' : ''}`}>
                <StudentAvatar name={client.student.name ?? '?'} />
                <span className="client-copy">
                  <strong>{client.student.name}</strong>
                  <small>@{client.student.username} · desde {formatDate(client.since)}</small>
                  <small className="client-access">{granted.length ? `Liberado: ${granted.join(', ')}` : 'Nenhum dado liberado ainda'}</small>
                </span>
                {client.anamnesisStatus && <span className={`chip status-${client.anamnesisStatus.toLowerCase()}`}>{STATUS_LABEL[client.anamnesisStatus]}</span>}
              </Link>
            </li>
          })}
        </ul>}
    </>}
  </section>
}

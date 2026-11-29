import { LockSimple, SignOut } from '@phosphor-icons/react'
import { useCallback, useEffect, useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import SharedAnamnesisPanel from '../../components/anamnesis/SharedAnamnesisPanel'
import BackLink from '../../components/BackLink'
import { useConfirm } from '../../components/ConfirmDialog'
import FeedbackBanner, { Feedback } from '../../components/FeedbackBanner'
import { FichaSummary } from '../../components/profile/ProfileParts'
import SectionHeader from '../../components/SectionHeader'
import Segmented from '../../components/Segmented'
import StateMessage from '../../components/StateMessage'
import StudentAvatar from '../../components/StudentAvatar'
import { errorMessage } from '../../services/api'
import { ClientDetail, endClient, getClient, getClientAnamnesis } from '../../services/nutrition'
import { formatDate } from '../../utils/format'
import { grantedLabels } from './NutritionClients'

type View = 'anamnese' | 'ficha'

/**
 * Aluno visto pelo nutricionista (v1.2.0 / v0.1.1): só o que o aluno liberou a ESTE vínculo — ficha
 * (somente leitura) e partes da anamnese. Nada de treinos. Encerrar o acompanhamento corta o acesso na hora.
 */
export default function NutritionClientDetail() {
  const { id = '' } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const [data, setData] = useState<ClientDetail | null>(null)
  const [error, setError] = useState('')
  const [reloadKey, setReloadKey] = useState(0)
  const [feedback, setFeedback] = useState<Feedback | null>(null)
  const [busy, setBusy] = useState(false)
  const [confirm, confirmDialog] = useConfirm()
  const [params, setParams] = useSearchParams()
  const view: View = params.get('view') === 'ficha' ? 'ficha' : 'anamnese'
  const loadAnamnesis = useCallback(() => getClientAnamnesis(id), [id])

  useEffect(() => {
    let active = true
    setError('')
    getClient(id).then(result => { if (active) setData(result) })
      .catch(err => { if (active) setError(errorMessage(err, 'Não foi possível carregar o aluno.')) })
    return () => { active = false }
  }, [id, reloadKey])

  async function end() {
    if (!data) return
    const ok = await confirm({ title: `Encerrar acompanhamento de ${data.client.student.name ?? 'este aluno'}?`, message: 'Você deixa de ver a ficha e a anamnese dele na hora. Um novo vínculo só com novo convite aceito.', confirmLabel: 'Encerrar', tone: 'danger' })
    if (!ok) return
    setBusy(true)
    try {
      await endClient(id)
      navigate('/nutrition/clients', { replace: true, state: { feedback: 'Acompanhamento encerrado.' } })
    } catch (err) {
      setFeedback({ text: errorMessage(err, 'Não foi possível encerrar.'), tone: 'error' })
      setBusy(false)
    }
  }

  if (error) return <section className="page-section"><BackLink to="/nutrition/clients" label="Alunos" /><StateMessage kind="error" text={error} onRetry={() => setReloadKey(key => key + 1)} /></section>
  if (!data) return <section className="page-section"><StateMessage kind="loading" text="Carregando aluno..." /></section>

  const { client, profile } = data
  const granted = grantedLabels(client.permissions)

  return <section className="page-section">
    <BackLink to="/nutrition/clients" label="Alunos" />
    <FeedbackBanner feedback={feedback} onDismiss={() => setFeedback(null)} />
    <header className="profile-hero">
      <StudentAvatar name={client.student.name ?? '?'} />
      <div className="profile-hero-copy">
        <h1>{client.student.name}</h1>
        <small>@{client.student.username} · acompanhado desde {formatDate(client.since)}</small>
        <span className="chip">{granted.length ? `Liberado: ${granted.join(', ')}` : 'Nenhum dado liberado'}</span>
      </div>
    </header>

    <div className="detail-tabs"><Segmented label="Seções do aluno" value={view} onChange={value => setParams(value === 'anamnese' ? {} : { view: value }, { replace: true })}
      options={[{ value: 'anamnese', label: 'Anamnese' }, { value: 'ficha', label: 'Ficha' }]} /></div>

    {view === 'anamnese' && <section className="home-section"><SectionHeader title="Anamnese" /><SharedAnamnesisPanel load={loadAnamnesis} /></section>}
    {view === 'ficha' && <section className="home-section">
      <SectionHeader title="Ficha" />
      {profile
        ? <FichaSummary profile={profile} footer={<p className="field-hint">Somente leitura. Medidas são registradas pelo aluno ou pelo personal autorizado.</p>} />
        : <div className="side-empty"><LockSimple size={22} weight="duotone" aria-hidden="true" /><p>O aluno não liberou as medidas para você.</p></div>}
    </section>}

    <section className="home-section danger-zone">
      <button className="button secondary danger-text" type="button" onClick={end} disabled={busy}><SignOut size={17} />Encerrar acompanhamento</button>
    </section>
    {confirmDialog}
  </section>
}

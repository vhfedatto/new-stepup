import { Info, LockSimple } from '@phosphor-icons/react'
import { useEffect, useState } from 'react'
import { SharedAnamnesis, STATUS_LABEL } from '../../services/anamnesis'
import { errorMessage } from '../../services/api'
import { formatDateTime } from '../../utils/format'
import StateMessage from '../StateMessage'
import AnamnesisView from './AnamnesisView'

/**
 * v1.2.0 / v0.1.1 — anamnese vista por um profissional (personal ou nutricionista): só a versão concluída mais recente e só as partes que o
 * aluno liberou para ESTE vínculo (decidido no backend). Nada é usado para alterar treino ou dieta automaticamente.
 */
export default function SharedAnamnesisPanel({ load, owner = 'o aluno' }: { load: () => Promise<SharedAnamnesis>; owner?: string }) {
  const [data, setData] = useState<SharedAnamnesis | null>(null)
  const [error, setError] = useState('')
  const [reloadKey, setReloadKey] = useState(0)

  useEffect(() => {
    let active = true
    setError('')
    load().then(result => { if (active) setData(result) })
      .catch(err => { if (active) setError(errorMessage(err, 'Não foi possível carregar a anamnese.')) })
    return () => { active = false }
  }, [load, reloadKey])

  if (error) return <StateMessage kind="error" text={error} onRetry={() => setReloadKey(key => key + 1)} />
  if (!data) return <StateMessage kind="loading" text="Carregando anamnese..." rows={2} />
  if (!data.scopes.activity && !data.scopes.health && !data.scopes.nutrition) {
    return <div className="side-empty"><LockSimple size={22} weight="duotone" aria-hidden="true" /><p>A anamnese não foi compartilhada com você. {owner[0].toUpperCase() + owner.slice(1)} decide, parte por parte, em Meu perfil › Profissionais.</p></div>
  }
  if (data.revisionNumber == null) {
    return <div className="side-empty"><Info size={22} weight="duotone" aria-hidden="true" /><p>{data.status === 'IN_PROGRESS' ? `${owner[0].toUpperCase() + owner.slice(1)} começou a anamnese, mas ainda não concluiu.` : `${owner[0].toUpperCase() + owner.slice(1)} ainda não preencheu a anamnese.`}</p></div>
  }
  return <>
    <p className="anamnesis-meta"><span className={`chip status-${(data.status ?? '').toLowerCase()}`}>{data.status ? STATUS_LABEL[data.status] : ''}</span>
      Versão {data.revisionNumber} · {data.submittedAt ? formatDateTime(data.submittedAt) : ''}</p>
    <AnamnesisView answers={data} shared={data.scopes} />
    <p className="field-hint">Respostas informadas pelo aluno, sem avaliação clínica. Não substituem avaliação profissional nem liberação médica.</p>
  </>
}

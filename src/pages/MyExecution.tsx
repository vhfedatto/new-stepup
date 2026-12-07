import { useEffect, useState } from 'react'
import { useParams } from 'react-router-dom'
import BackLink from '../components/BackLink'
import ExecutionDetailView from '../components/ExecutionDetailView'
import FeedbackBanner, { Feedback } from '../components/FeedbackBanner'
import StateMessage from '../components/StateMessage'
import { errorMessage } from '../services/api'
import { ExecutionDetail, getMyExecution } from '../services/history'

/** v0.1.2 — detalhe de uma sessão concluída do aluno, com correção auditada. */
export default function MyExecution() {
  const { id } = useParams<{ id: string }>()
  const [detail, setDetail] = useState<ExecutionDetail | null>(null)
  const [error, setError] = useState('')
  const [feedback, setFeedback] = useState<Feedback | null>(null)

  useEffect(() => {
    if (!id) return
    let active = true
    getMyExecution(id)
      .then(result => { if (active) setDetail(result) })
      .catch(err => { if (active) setError(errorMessage(err, 'Não foi possível carregar a sessão.')) })
    return () => { active = false }
  }, [id])

  return <section className="page-section">
    <BackLink to="/my-history" label="Histórico" />
    <FeedbackBanner feedback={feedback} onDismiss={() => setFeedback(null)} />
    {error && <StateMessage kind="error" text={error} />}
    {!error && !detail && <StateMessage kind="loading" />}
    {detail && <ExecutionDetailView detail={detail} onCorrected={updated => { setDetail(updated); setFeedback({ text: 'Correção registrada.' }) }} />}
  </section>
}

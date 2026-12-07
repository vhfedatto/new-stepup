import { useEffect, useState } from 'react'
import { useParams } from 'react-router-dom'
import BackLink from '../components/BackLink'
import ExecutionDetailView from '../components/ExecutionDetailView'
import StateMessage from '../components/StateMessage'
import { errorMessage } from '../services/api'
import { ExecutionDetail, getStudentExecution } from '../services/history'

/** v0.1.2 — personal: detalhe de uma sessão do aluno (somente leitura, dentro do que foi autorizado). */
export default function StudentExecution() {
  const { id, executionId } = useParams<{ id: string; executionId: string }>()
  const [detail, setDetail] = useState<ExecutionDetail | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!id || !executionId) return
    let active = true
    getStudentExecution(id, executionId)
      .then(result => { if (active) setDetail(result) })
      .catch(err => { if (active) setError(errorMessage(err, 'Não foi possível carregar a sessão.')) })
    return () => { active = false }
  }, [id, executionId])

  return <section className="page-section">
    <BackLink to={`/students/${id}?tab=history`} label="Histórico do aluno" />
    {error && <StateMessage kind="error" text={error} />}
    {!error && !detail && <StateMessage kind="loading" />}
    {detail && <ExecutionDetailView detail={detail} />}
  </section>
}

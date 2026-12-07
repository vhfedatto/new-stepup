import HistoryView from '../components/HistoryView'
import PageHeader from '../components/PageHeader'
import { getMyHistory } from '../services/history'

const detailHref = (executionId: number) => `/my-history/${executionId}`

/** v0.1.2 — histórico completo do aluno: todas as sessões concluídas, de treinos próprios e prescritos. */
export default function MyHistory() {
  return <section className="page-section">
    <PageHeader title="Histórico" />
    <p className="page-lead">Tudo o que você registrou, do mais recente para o mais antigo. Os dados são seus: continuam aqui mesmo sem personal.</p>
    <HistoryView load={getMyHistory} detailHref={detailHref} emptyText="Conclua um treino e ele aparece aqui, com séries, cargas e volume." />
  </section>
}

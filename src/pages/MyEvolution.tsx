import EvolutionView from '../components/EvolutionView'
import PageHeader from '../components/PageHeader'
import { getMyEvolution } from '../services/evolution'

/** Dashboard do aluno (v0.1.8): a própria evolução, de todos os treinos registrados. */
export default function MyEvolution() {
  return <section className="page-section">
    <PageHeader title="Minha evolução" />
    <EvolutionView load={getMyEvolution} viewer="student" sessionHref={executionId => `/my-history/${executionId}`} />
  </section>
}

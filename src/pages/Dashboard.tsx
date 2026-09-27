import { ArrowRight, Barbell, Plus } from '@phosphor-icons/react'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import SectionHeader from '../components/SectionHeader'
import StudentAvatar from '../components/StudentAvatar'
import { listStudents, Student } from '../services/students'

export default function Dashboard() {
  const [students, setStudents] = useState<Student[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let active = true
    listStudents()
      .then(items => { if (active) setStudents(items.slice(0, 3)) })
      .catch(() => undefined)
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [])

  return <section className="home-page">
    <header className="home-greeting">
      <h1>Olá, personal <span aria-hidden="true">👋</span></h1>
      <p>Vamos cuidar da evolução dos seus alunos.</p>
    </header>

    <div className="home-layout">
      <div className="home-primary-column">
        <Link className="primary-action" to="/students/new">
          <span className="primary-action-icon"><Plus size={22} weight="bold" /></span>
          <span><strong>Adicionar aluno</strong><small>Comece um novo acompanhamento</small></span>
          <ArrowRight className="primary-action-arrow" size={21} />
        </Link>

        <section className="home-section">
          <SectionHeader title="Alunos" action={<Link className="section-link" to="/students">Ver todos <ArrowRight size={16} /></Link>} />
          <div className="home-student-list">
            {loading && <p className="inline-state">Carregando...</p>}
            {!loading && students.length === 0 && <p className="inline-state">Nenhum aluno cadastrado.</p>}
            {!loading && students.map(student => <Link className="home-student-row" to={`/students/${student.id}/edit`} key={student.id}>
              <StudentAvatar name={student.name} />
              <span className="student-copy"><strong>{student.name}</strong><small>{student.email}</small></span>
              <ArrowRight size={18} aria-hidden="true" />
            </Link>)}
          </div>
        </section>
      </div>

      <aside className="home-secondary-column">
        <SectionHeader title="Treinos" />
        <div className="coming-card">
          <span className="coming-card-icon"><Barbell size={22} weight="duotone" /></span>
          <div><strong>Em breve</strong><p>Planejamento de treinos em um só lugar.</p></div>
        </div>
      </aside>
    </div>
  </section>
}

import { Barbell, Pulse, UsersThree } from '@phosphor-icons/react'
import { useNavigate } from 'react-router-dom'
import PageHeader from '../components/PageHeader'
import { getSession } from '../services/auth'

export default function Dashboard() {
  const session = getSession(); const navigate = useNavigate(); const firstName = session?.email?.split('@')[0] || 'profissional'
  return <section className="page-content"><PageHeader eyebrow="Visão geral" title={`Olá, ${firstName}`} description="Tenha uma visão simples do seu espaço de acompanhamento e continue construindo evolução com seus alunos." /><div className="dashboard-intro"><p className="eyebrow">Seu espaço StepUp</p><h1>Organização para treinar melhor.</h1><p>Estamos preparando novos recursos para deixar sua rotina ainda mais fluida. Por enquanto, comece pela sua lista de alunos.</p></div><div className="dashboard-grid"><article className="dashboard-card"><div className="dashboard-card-icon"><UsersThree size={22} weight="duotone" /></div><h2>Alunos</h2><p>Gerencie seus alunos e seus próximos acompanhamentos.</p><button className="button secondary" onClick={() => navigate('/students')}>Ver alunos</button></article><article className="dashboard-card"><div className="dashboard-card-icon"><Barbell size={22} weight="duotone" /></div><h2>Treinos</h2><p>Em breve, sua organização de treinos ficará aqui.</p></article><article className="dashboard-card"><div className="dashboard-card-icon"><Pulse size={22} weight="duotone" /></div><h2>Atividade</h2><p>Em breve, acompanhe a evolução da sua rotina.</p></article></div></section>
}

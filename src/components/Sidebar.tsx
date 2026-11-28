import { Plus, SignOut } from '@phosphor-icons/react'
import { Link, NavLink } from 'react-router-dom'
import { getSession } from '../services/session'
import AppLogo from './AppLogo'
import { navItemsFor } from './navItems'

export default function Sidebar({ onLogout }: { onLogout: () => void }) {
  const session = getSession()
  const role = session?.user.role
  return <aside className="app-sidebar">
    <AppLogo />
    <nav className="sidebar-nav" aria-label="Navegação principal">
      {navItemsFor(role).map(item => <NavLink key={item.to} to={item.to}>{item.icon(20)}<span>{item.label}</span></NavLink>)}
    </nav>
    {role === 'PERSONAL' && <Link className="button sidebar-cta" to="/workouts/new"><Plus size={18} weight="bold" />Criar treino</Link>}
    {session && <p className="sidebar-user"><strong>{session.user.name}</strong><span>{role === 'STUDENT' ? 'Aluno' : 'Personal'}</span></p>}
    <button className="sidebar-logout" type="button" onClick={onLogout}><SignOut size={18} />Sair</button>
  </aside>
}

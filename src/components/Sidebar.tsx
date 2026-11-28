import { Gear, Plus, SignOut } from '@phosphor-icons/react'
import { Link, NavLink } from 'react-router-dom'
import { getSession } from '../services/session'
import AppLogo from './AppLogo'
import { navItemsFor } from './navItems'
import StudentAvatar from './StudentAvatar'

export default function Sidebar({ onLogout }: { onLogout: () => void }) {
  const session = getSession()
  const role = session?.user.role
  return <aside className="app-sidebar">
    <AppLogo />
    <nav className="sidebar-nav" aria-label="Navegação principal">
      {navItemsFor(role).map(item => <NavLink key={item.to} to={item.to}>{item.icon(20)}<span>{item.label}</span></NavLink>)}
    </nav>
    {role === 'PERSONAL' && <Link className="button sidebar-cta" to="/workouts/new"><Plus size={18} weight="bold" />Criar treino</Link>}
    <div className="sidebar-footer">
      {session && <div className="sidebar-user">
        <StudentAvatar name={session.user.name} />
        <p><strong>{session.user.name}</strong><span>{role === 'STUDENT' ? 'Aluno' : 'Personal'}</span></p>
      </div>}
      <NavLink className="sidebar-link" to="/settings"><Gear size={18} />Ajustes</NavLink>
      <button className="sidebar-logout" type="button" onClick={onLogout}><SignOut size={18} />Sair</button>
    </div>
  </aside>
}

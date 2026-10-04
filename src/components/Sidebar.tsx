import { SignOut } from '@phosphor-icons/react'
import { NavLink } from 'react-router-dom'
import { getSession } from '../services/session'
import AppLogo from './AppLogo'
import { navItemsFor } from './navItems'

export default function Sidebar({ onLogout }: { onLogout: () => void }) {
  const session = getSession()
  return <aside className="app-sidebar">
    <AppLogo />
    <nav className="sidebar-nav" aria-label="Navegação principal">
      {navItemsFor(session?.user.role).map(item => <NavLink key={item.to} to={item.to}>{item.icon(20)}<span>{item.label}</span></NavLink>)}
    </nav>
    {session && <p className="sidebar-user"><strong>{session.user.name}</strong><span>{session.user.role === 'STUDENT' ? 'Aluno' : 'Personal'}</span></p>}
    <button className="sidebar-logout" type="button" onClick={onLogout}><SignOut size={18} />Sair</button>
  </aside>
}

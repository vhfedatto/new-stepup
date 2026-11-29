import { Plus } from '@phosphor-icons/react'
import { Link, NavLink } from 'react-router-dom'
import { getSession } from '../services/session'
import AppLogo from './AppLogo'
import { usePendingLinkRequests } from './navBadges'
import { navItemsFor } from './navItems'
import UserMenu from './UserMenu'

export default function Sidebar({ onLogout }: { onLogout: () => void }) {
  const role = getSession()?.user.role
  const pending = usePendingLinkRequests()
  return <aside className="app-sidebar">
    <AppLogo />
    <nav className="sidebar-nav" aria-label="Navegação principal">
      {navItemsFor(role).map(item => <NavLink key={item.to} to={item.to} end={item.end}>{item.icon(20)}<span>{item.label}</span>{item.badge && pending > 0 && <span className="nav-badge" aria-label={`${pending} convite${pending > 1 ? 's' : ''} pendente${pending > 1 ? 's' : ''}`}>{pending}</span>}</NavLink>)}
    </nav>
    {role === 'PERSONAL' && <Link className="button sidebar-cta" to="/workouts/new"><Plus size={18} weight="bold" />Criar treino</Link>}
    {/* v1.1.1: o bloco do usuário vira o menu da conta (Meu perfil, Configurações, Sair). */}
    <div className="sidebar-footer">
      <UserMenu variant="sidebar" onLogout={onLogout} />
    </div>
  </aside>
}

import { Plus } from '@phosphor-icons/react'
import { CSSProperties } from 'react'
import { Link, NavLink } from 'react-router-dom'
import { getSession } from '../services/session'
import { hasBottomNav, navItemsFor } from './navItems'

/**
 * Navegação inferior. Para o personal, "Criar treino" fica no centro, maior e elevado:
 * a ação mais frequente na zona de alcance do polegar (Lei de Fitts).
 */
export default function MobileBottomNav() {
  const role = getSession()?.user.role
  if (!hasBottomNav(role)) return null
  const items = navItemsFor(role)
  const links = items.map(item => <NavLink key={item.to} to={item.to}><span className="bottom-nav-icon">{item.icon(22)}</span><span>{item.label}</span></NavLink>)
  if (role === 'PERSONAL') {
    const middle = Math.ceil(links.length / 2)
    links.splice(middle, 0, <Link key="fab" className="bottom-nav-fab" to="/workouts/new" aria-label="Criar treino"><Plus size={26} weight="bold" /></Link>)
  }
  return <nav className="bottom-nav" aria-label="Navegação principal" style={{ '--nav-items': links.length } as CSSProperties}>{links}</nav>
}

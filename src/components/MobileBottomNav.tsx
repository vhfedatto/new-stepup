import { CSSProperties } from 'react'
import { NavLink } from 'react-router-dom'
import { getSession } from '../services/session'
import { hasBottomNav, navItemsFor } from './navItems'

export default function MobileBottomNav() {
  const role = getSession()?.user.role
  if (!hasBottomNav(role)) return null
  const items = navItemsFor(role)
  return <nav className="bottom-nav" aria-label="Navegação principal" style={{ '--nav-items': items.length } as CSSProperties}>
    {items.map(item => <NavLink key={item.to} to={item.to}>{item.icon(22)}<span>{item.label}</span></NavLink>)}
  </nav>
}

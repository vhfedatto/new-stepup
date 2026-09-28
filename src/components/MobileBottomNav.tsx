import { CSSProperties } from 'react'
import { NavLink } from 'react-router-dom'
import { getSession } from '../services/session'
import { navItemsFor } from './navItems'

export default function MobileBottomNav() {
  const items = navItemsFor(getSession()?.user.role)
  return <nav className="bottom-nav" aria-label="Navegação principal" style={{ '--nav-items': items.length } as CSSProperties}>
    {items.map(item => <NavLink key={item.to} to={item.to}>{item.icon(22)}<span>{item.label}</span></NavLink>)}
  </nav>
}

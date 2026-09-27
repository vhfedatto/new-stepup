import { House, UsersThree } from '@phosphor-icons/react'
import { NavLink } from 'react-router-dom'

export default function MobileBottomNav() {
  return <nav className="bottom-nav" aria-label="Navegação principal">
    <NavLink to="/dashboard"><House size={22} weight="duotone" /><span>Início</span></NavLink>
    <NavLink to="/students"><UsersThree size={22} weight="duotone" /><span>Alunos</span></NavLink>
  </nav>
}

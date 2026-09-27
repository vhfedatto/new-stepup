import { House, SignOut, UsersThree } from '@phosphor-icons/react'
import { NavLink } from 'react-router-dom'
import AppLogo from './AppLogo'

export default function Sidebar({ onLogout }: { onLogout: () => void }) {
  return <aside className="app-sidebar">
    <AppLogo />
    <nav className="sidebar-nav" aria-label="Navegação principal">
      <NavLink to="/dashboard"><House size={20} weight="duotone" /><span>Início</span></NavLink>
      <NavLink to="/students"><UsersThree size={20} weight="duotone" /><span>Alunos</span></NavLink>
    </nav>
    <button className="sidebar-logout" type="button" onClick={onLogout}><SignOut size={18} />Sair</button>
  </aside>
}

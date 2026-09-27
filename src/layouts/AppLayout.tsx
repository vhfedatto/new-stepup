import { Outlet, useLocation, useNavigate, Link } from 'react-router-dom'
import { House, SignOut, UsersThree } from '@phosphor-icons/react'
import AppLogo from '../components/AppLogo'
import { logout } from '../services/auth'

export default function AppLayout() {
  const location = useLocation(); const navigate = useNavigate()
  if (location.pathname === '/login') return <Outlet />
  const handleLogout = () => { logout(); navigate('/login', { replace: true }) }
  const links = [{ to: '/dashboard', label: 'Dashboard', icon: House }, { to: '/students', label: 'Alunos', icon: UsersThree }]
  return <div className="app-shell"><aside className="app-sidebar"><AppLogo /><p className="sidebar-label">Menu principal</p><nav className="app-nav">{links.map(({ to, label, icon: Icon }) => <Link key={to} className={location.pathname === to || (to === '/students' && location.pathname.startsWith('/students/')) ? 'active' : ''} to={to}><Icon size={20} weight="duotone" />{label}</Link>)}</nav><div className="sidebar-footer"><button type="button" onClick={handleLogout}><SignOut size={19} />Sair</button></div></aside><header className="mobile-header"><AppLogo /><nav>{links.map(({ to, label, icon: Icon }) => <Link key={to} aria-label={label} className={location.pathname === to ? 'active' : ''} to={to}><Icon size={20} /></Link>)}</nav></header><main className="app-main"><Outlet /></main></div>
}

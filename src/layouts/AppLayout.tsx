import { Link, Outlet, useLocation } from 'react-router-dom'

export default function AppLayout() {
  const location = useLocation()
  return <div className="app-shell"><header className="app-header"><Link className="brand" to="/login">StepUp</Link><nav><Link className={location.pathname === '/login' ? 'active' : ''} to="/login">Login</Link><Link className={location.pathname === '/dashboard' ? 'active' : ''} to="/dashboard">Dashboard</Link><Link className={location.pathname.startsWith('/students') ? 'active' : ''} to="/students">Alunos</Link></nav></header><main className="app-main"><Outlet /></main></div>
}

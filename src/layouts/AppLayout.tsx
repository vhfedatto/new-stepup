import { Outlet, useLocation, useNavigate } from 'react-router-dom'
import AppHeader from '../components/AppHeader'
import MobileBottomNav from '../components/MobileBottomNav'
import Sidebar from '../components/Sidebar'
import { logout } from '../services/auth'

export default function AppLayout() {
  const location = useLocation()
  const navigate = useNavigate()

  if (location.pathname === '/login') return <Outlet />

  function handleLogout() {
    logout()
    navigate('/login', { replace: true })
  }

  return <div className="app-shell">
    <Sidebar onLogout={handleLogout} />
    <div className="app-frame">
      <AppHeader onLogout={handleLogout} />
      <main className="app-main"><Outlet /></main>
      <MobileBottomNav />
    </div>
  </div>
}

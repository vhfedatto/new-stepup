import { useEffect } from 'react'
import { Outlet, useLocation, useNavigate } from 'react-router-dom'
import AppHeader from '../components/AppHeader'
import MobileBottomNav from '../components/MobileBottomNav'
import Sidebar from '../components/Sidebar'
import { hasBottomNav } from '../components/navItems'
import { UNAUTHORIZED_EVENT } from '../services/api'
import { logout } from '../services/auth'
import { getSession } from '../services/session'

function closeMenus(except?: Node | null) {
  document.querySelectorAll('details.header-menu[open], details.student-menu[open]').forEach(menu => {
    if (!except || !menu.contains(except)) menu.removeAttribute('open')
  })
}

export default function AppLayout() {
  const location = useLocation()
  const navigate = useNavigate()

  // Token expirado/recusado pela API em qualquer tela: volta para o login.
  useEffect(() => {
    const onUnauthorized = () => navigate('/login', { replace: true, state: { expired: true } })
    window.addEventListener(UNAUTHORIZED_EVENT, onUnauthorized)
    return () => window.removeEventListener(UNAUTHORIZED_EVENT, onUnauthorized)
  }, [navigate])

  // Menus de ações (<details>) fecham ao trocar de tela ou ao tocar fora deles.
  useEffect(() => { closeMenus() }, [location.pathname])
  useEffect(() => {
    const onPointerDown = (event: PointerEvent) => closeMenus(event.target as Node | null)
    document.addEventListener('pointerdown', onPointerDown)
    return () => document.removeEventListener('pointerdown', onPointerDown)
  }, [])

  if (location.pathname === '/login') return <Outlet />

  function handleLogout() {
    logout()
    navigate('/login', { replace: true })
  }

  const withBottomNav = hasBottomNav(getSession()?.user.role)

  return <div className="app-shell">
    <Sidebar onLogout={handleLogout} />
    <div className={`app-frame${withBottomNav ? ' with-bottom-nav' : ''}`}>
      <AppHeader onLogout={handleLogout} />
      <main className="app-main"><Outlet /></main>
      <MobileBottomNav />
    </div>
  </div>
}

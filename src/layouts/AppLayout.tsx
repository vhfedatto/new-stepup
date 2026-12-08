import { useEffect } from 'react'
import { Outlet, useLocation, useNavigate } from 'react-router-dom'
import AppHeader from '../components/AppHeader'
import MobileBottomNav from '../components/MobileBottomNav'
import { useNavBadgeSync } from '../components/navBadges'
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
  const publicPage = location.pathname === '/login' || location.pathname === '/signup'
  useNavBadgeSync(publicPage ? undefined : getSession()?.user.role)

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
    // Esc fecha o menu aberto e devolve o foco ao botão que o abriu.
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      const open = document.querySelector<HTMLDetailsElement>('details.header-menu[open], details.student-menu[open]')
      if (!open) return
      open.removeAttribute('open')
      open.querySelector<HTMLElement>('summary')?.focus()
    }
    document.addEventListener('pointerdown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [])

  if (publicPage) return <Outlet />

  // v1.2.x: o Workout Player ocupa a tela inteira (foco no exercício; sem barra lateral nem navegação inferior).
  if (/^\/my-workouts\/[^/]+\/play\/?$/.test(location.pathname)) return <div className="focus-shell"><Outlet /></div>

  function handleLogout() {
    logout()
    navigate('/login', { replace: true })
  }

  const withBottomNav = hasBottomNav(getSession()?.user.role)

  return <div className="app-shell">
    <Sidebar onLogout={handleLogout} />
    <div className={`app-frame${withBottomNav ? ' with-bottom-nav' : ''}`}>
      <AppHeader onLogout={handleLogout} />
      {/* key por rota: cada tela entra com uma transição curta (desligada durante a expansão de card). */}
      <main className="app-main"><div className="page" key={location.pathname}><Outlet /></div></main>
      <MobileBottomNav />
    </div>
  </div>
}

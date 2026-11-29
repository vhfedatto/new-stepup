import AppLogo from './AppLogo'
import UserMenu from './UserMenu'

export default function AppHeader({ onLogout }: { onLogout: () => void }) {
  return <header className="mobile-app-header">
    <AppLogo />
    <UserMenu variant="header" onLogout={onLogout} />
  </header>
}

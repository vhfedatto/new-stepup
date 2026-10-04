import { SignOut, UserCircle } from '@phosphor-icons/react'
import AppLogo from './AppLogo'

export default function AppHeader({ onLogout }: { onLogout: () => void }) {
  return <header className="mobile-app-header">
    <AppLogo />
    <details className="header-menu">
      <summary aria-label="Abrir menu da conta">
        <UserCircle size={25} weight="duotone" />
      </summary>
      <div className="header-menu-popover">
        <button type="button" onClick={onLogout}><SignOut size={18} />Sair</button>
      </div>
    </details>
  </header>
}

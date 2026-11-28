import { SignOut, UserCircle } from '@phosphor-icons/react'
import { getSession } from '../services/session'
import AppLogo from './AppLogo'

export default function AppHeader({ onLogout }: { onLogout: () => void }) {
  const user = getSession()?.user
  return <header className="mobile-app-header">
    <AppLogo />
    <details className="header-menu">
      <summary aria-label="Abrir menu da conta">
        <UserCircle size={25} weight="duotone" />
      </summary>
      <div className="header-menu-popover">
        {user && <p className="header-menu-user"><strong>{user.name}</strong><span>{user.role === 'STUDENT' ? 'Aluno' : 'Personal'}</span></p>}
        <button type="button" onClick={onLogout}><SignOut size={18} />Sair</button>
      </div>
    </details>
  </header>
}

import { Gear, SignOut } from '@phosphor-icons/react'
import { Link } from 'react-router-dom'
import { getSession } from '../services/session'
import AppLogo from './AppLogo'
import StudentAvatar from './StudentAvatar'

export default function AppHeader({ onLogout }: { onLogout: () => void }) {
  const user = getSession()?.user
  return <header className="mobile-app-header">
    <AppLogo />
    <details className="header-menu">
      <summary aria-label="Abrir menu da conta">
        {user ? <StudentAvatar name={user.name} /> : null}
      </summary>
      <div className="header-menu-popover">
        {user && <p className="header-menu-user"><strong>{user.name}</strong><span>{user.role === 'STUDENT' ? 'Aluno' : 'Personal'}</span></p>}
        <Link to="/settings"><Gear size={18} />Ajustes</Link>
        <button type="button" onClick={onLogout}><SignOut size={18} />Sair</button>
      </div>
    </details>
  </header>
}

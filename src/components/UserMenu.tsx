import { Gear, SignOut, UserCircle } from '@phosphor-icons/react'
import { useEffect, useState } from 'react'
import { NavLink } from 'react-router-dom'
import { ACCOUNT_CHANGED_EVENT, profilePathFor } from '../services/account'
import { getSession } from '../services/session'
import StudentAvatar from './StudentAvatar'

/** Nome exibido acompanha a edição em "Meu perfil" (evento disparado pelo service da conta). */
function useSessionUser() {
  const [user, setUser] = useState(() => getSession()?.user)
  useEffect(() => {
    const refresh = () => setUser(getSession()?.user)
    window.addEventListener(ACCOUNT_CHANGED_EVENT, refresh)
    return () => window.removeEventListener(ACCOUNT_CHANGED_EVENT, refresh)
  }, [])
  return user
}

/**
 * v1.1.1 — menu da conta (avatar/nome): Meu perfil, Configurações e Sair. Mesmo <details> dos outros menus
 * (o AppLayout fecha ao trocar de tela, ao tocar fora e com Esc). variant "sidebar": bloco do usuário no
 * rodapé da barra lateral (abre para cima); "header": avatar do cabeçalho no celular.
 */
export default function UserMenu({ onLogout, variant }: { onLogout: () => void; variant: 'sidebar' | 'header' }) {
  const user = useSessionUser()
  if (!user) return null
  const roleLabel = user.role === 'STUDENT' ? 'Aluno' : 'Personal'
  return <details className={`header-menu user-menu user-menu-${variant}`}>
    <summary aria-label={`Menu da conta de ${user.name}`}>
      <StudentAvatar name={user.name} />
      {variant === 'sidebar' && <span className="user-menu-copy"><strong>{user.name}</strong><span>{roleLabel}</span></span>}
    </summary>
    <div className="header-menu-popover">
      <p className="header-menu-user"><strong>{user.name}</strong><span>{user.username ? `@${user.username} · ` : ''}{roleLabel}</span></p>
      <NavLink to={profilePathFor(user.role)}><UserCircle size={18} />Meu perfil</NavLink>
      <NavLink to="/settings"><Gear size={18} />Configurações</NavLink>
      <button type="button" onClick={onLogout}><SignOut size={18} />Sair</button>
    </div>
  </details>
}

import { Barbell, ChartLineUp, ClipboardText, House, ListChecks, UserCircle, UsersThree } from '@phosphor-icons/react'
import { ReactNode } from 'react'
import { Role } from '../services/session'

export type NavItem = { to: string; label: string; icon: (size: number) => ReactNode; /** Mostra o selo de convites pendentes. */ badge?: 'linkRequests' }

const personalItems: NavItem[] = [
  { to: '/dashboard', label: 'Início', icon: size => <House size={size} weight="duotone" /> },
  { to: '/students', label: 'Alunos', icon: size => <UsersThree size={size} weight="duotone" /> },
  { to: '/exercises', label: 'Exercícios', icon: size => <Barbell size={size} weight="duotone" /> },
  { to: '/workouts', label: 'Treinos', icon: size => <ClipboardText size={size} weight="duotone" /> },
]

/** Aluno (v0.1.8): treinos (início), evolução e perfil (ficha, medidas, convites e permissões). */
const studentItems: NavItem[] = [
  { to: '/my-workouts', label: 'Treinos', icon: size => <ListChecks size={size} weight="duotone" /> },
  { to: '/my-evolution', label: 'Evolução', icon: size => <ChartLineUp size={size} weight="duotone" /> },
  { to: '/my-profile', label: 'Perfil', icon: size => <UserCircle size={size} weight="duotone" />, badge: 'linkRequests' },
]

export function navItemsFor(role: Role | undefined) {
  return role === 'STUDENT' ? studentItems : personalItems
}

/** Navegação inferior só faz sentido com mais de um destino. */
export function hasBottomNav(role: Role | undefined) {
  return navItemsFor(role).length > 1
}

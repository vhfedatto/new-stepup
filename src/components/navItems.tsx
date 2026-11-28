import { Barbell, ClipboardText, House, ListChecks, UsersThree } from '@phosphor-icons/react'
import { ReactNode } from 'react'
import { Role } from '../services/session'

export type NavItem = { to: string; label: string; icon: (size: number) => ReactNode }

const personalItems: NavItem[] = [
  { to: '/dashboard', label: 'Início', icon: size => <House size={size} weight="duotone" /> },
  { to: '/students', label: 'Alunos', icon: size => <UsersThree size={size} weight="duotone" /> },
  { to: '/exercises', label: 'Exercícios', icon: size => <Barbell size={size} weight="duotone" /> },
  { to: '/workouts', label: 'Treinos', icon: size => <ClipboardText size={size} weight="duotone" /> },
]

/** O aluno tem um único destino: a lista de treinos é o início dele. */
const studentItems: NavItem[] = [
  { to: '/my-workouts', label: 'Meus treinos', icon: size => <ListChecks size={size} weight="duotone" /> },
]

export function navItemsFor(role: Role | undefined) {
  return role === 'STUDENT' ? studentItems : personalItems
}

/** Navegação inferior só faz sentido com mais de um destino. */
export function hasBottomNav(role: Role | undefined) {
  return navItemsFor(role).length > 1
}

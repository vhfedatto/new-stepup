import { Barbell, ChartLineUp, ClipboardText, ClockCounterClockwise, House, ListChecks, Notebook, UserCircle, UsersThree } from '@phosphor-icons/react'
import { ReactNode } from 'react'
import { Role } from '../services/session'

export type NavItem = { to: string; label: string; icon: (size: number) => ReactNode; /** Mostra o selo de convites pendentes. */ badge?: 'linkRequests'; /** Só ativo na rota exata (início com sub-rotas). */ end?: boolean }

const personalItems: NavItem[] = [
  { to: '/dashboard', label: 'Início', icon: size => <House size={size} weight="duotone" /> },
  { to: '/students', label: 'Alunos', icon: size => <UsersThree size={size} weight="duotone" /> },
  { to: '/exercises', label: 'Exercícios', icon: size => <Barbell size={size} weight="duotone" /> },
  { to: '/workouts', label: 'Treinos', icon: size => <ClipboardText size={size} weight="duotone" /> },
]

/** Aluno (v0.1.8; v0.1.2: + histórico): treinos (início), histórico, evolução e perfil (ficha, medidas, convites e permissões). */
const studentItems: NavItem[] = [
  { to: '/my-workouts', label: 'Treinos', icon: size => <ListChecks size={size} weight="duotone" /> },
  { to: '/my-history', label: 'Histórico', icon: size => <ClockCounterClockwise size={size} weight="duotone" /> },
  { to: '/my-evolution', label: 'Evolução', icon: size => <ChartLineUp size={size} weight="duotone" /> },
  { to: '/my-profile', label: 'Perfil', icon: size => <UserCircle size={size} weight="duotone" />, badge: 'linkRequests' },
]

/** Nutricionista (v1.2.0 / v0.1.1): início, alunos vinculados, anamneses autorizadas e perfil. */
const nutritionistItems: NavItem[] = [
  { to: '/nutrition', label: 'Início', icon: size => <House size={size} weight="duotone" />, end: true },
  { to: '/nutrition/clients', label: 'Alunos', icon: size => <UsersThree size={size} weight="duotone" /> },
  { to: '/nutrition/anamneses', label: 'Anamnese', icon: size => <Notebook size={size} weight="duotone" /> },
  { to: '/nutrition/profile', label: 'Meu perfil', icon: size => <UserCircle size={size} weight="duotone" /> },
]

export function navItemsFor(role: Role | undefined) {
  if (role === 'STUDENT') return studentItems
  if (role === 'NUTRITIONIST') return nutritionistItems
  return personalItems
}

/** Navegação inferior só faz sentido com mais de um destino. */
export function hasBottomNav(role: Role | undefined) {
  return navItemsFor(role).length > 1
}

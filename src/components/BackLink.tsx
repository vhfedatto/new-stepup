import { ArrowLeft } from '@phosphor-icons/react'
import { Link, useLocation } from 'react-router-dom'

/** Estado de navegação usado para "voltar" ao contexto de origem (ex.: do treino para o aluno). */
export type BackState = { from?: string; fromLabel?: string }

export type BackTarget = { to: string; label: string }

/** Origem informada pela tela anterior; sem ela (link direto, recarga), usa o destino padrão da tela. */
export function useBackTarget(fallback: BackTarget): BackTarget {
  const state = useLocation().state as BackState | null
  if (state?.from && state.from.startsWith('/')) return { to: state.from, label: state.fromLabel ?? 'Voltar' }
  return fallback
}

export default function BackLink({ to, label }: BackTarget) {
  return <Link className="back-link" to={to}><ArrowLeft size={18} weight="bold" aria-hidden="true" /><span>{label}</span></Link>
}

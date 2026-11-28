import { MouseEvent } from 'react'
import { flushSync } from 'react-dom'
import { Link, LinkProps, useNavigate } from 'react-router-dom'
import { prefersReducedMotion } from '../services/preferences'

type Props = LinkProps & { to: string; morph?: string }

/**
 * Link que "expande o mesmo elemento" — usado SÓ na visão do aluno (card de treino → cabeçalho do
 * treino, estruturas compatíveis). O card clicado vira o cabeçalho da tela de destino
 * (View Transitions API, nome compartilhado em CSS). Sem suporte do navegador, com movimento
 * reduzido ou com teclas modificadoras (abrir em nova aba), é um Link comum.
 */
export default function MorphLink({ to, state, onClick, morph = 'student-workout', ...rest }: Props) {
  const navigate = useNavigate()

  function handleClick(event: MouseEvent<HTMLAnchorElement>) {
    onClick?.(event)
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
    if (typeof document.startViewTransition !== 'function' || prefersReducedMotion()) return
    event.preventDefault()
    const element = event.currentTarget
    const root = document.documentElement
    element.style.viewTransitionName = morph
    root.dataset.morphing = 'true'
    const transition = document.startViewTransition(() => {
      element.style.viewTransitionName = ''
      flushSync(() => navigate(to, { state }))
    })
    transition.finished.finally(() => { delete root.dataset.morphing })
  }

  return <Link to={to} state={state} onClick={handleClick} {...rest} />
}

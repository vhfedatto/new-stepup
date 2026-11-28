import { CheckCircle, WarningCircle, X } from '@phosphor-icons/react'
import { useEffect, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'

export type Feedback = {
  text: string
  tone?: 'success' | 'error'
  /** Próximo passo sugerido (ex.: "Criar treino" depois de cadastrar um aluno). */
  action?: { to: string; label: string; state?: unknown }
}

function readFeedback(state: unknown): Feedback | null {
  const value = (state as { feedback?: string | Feedback } | null)?.feedback
  if (!value) return null
  return typeof value === 'string' ? { text: value } : value
}

/** Mensagem enviada pela tela anterior via navigate(..., { state: { feedback } }). */
export function useRouteFeedback() {
  const location = useLocation()
  const [feedback, setFeedback] = useState<Feedback | null>(() => readFeedback(location.state))
  useEffect(() => {
    const next = readFeedback(location.state)
    if (next) setFeedback(next)
  }, [location.state])
  return [feedback, setFeedback] as const
}

export default function FeedbackBanner({ feedback, onDismiss }: { feedback: Feedback | null; onDismiss: () => void }) {
  if (!feedback) return null
  const error = feedback.tone === 'error'
  return <div className={`feedback${error ? ' feedback-error' : ''}`} role={error ? 'alert' : 'status'}>
    {error ? <WarningCircle size={20} weight="duotone" aria-hidden="true" /> : <CheckCircle size={20} weight="duotone" aria-hidden="true" />}
    <p>{feedback.text}</p>
    {feedback.action && <Link className="feedback-action" to={feedback.action.to} state={feedback.action.state}>{feedback.action.label}</Link>}
    <button className="feedback-close" type="button" onClick={onDismiss} aria-label="Fechar aviso"><X size={16} weight="bold" /></button>
  </div>
}

import { Check, CheckCircle } from '@phosphor-icons/react'
import { formatDateTime } from '../utils/format'
import SwapIcon from './SwapIcon'

type Props = {
  busy: boolean
  error: string
  completedAt: string | null
  onComplete: () => void
}

/**
 * Concluir treino como um único elemento que muda de estado no lugar:
 * botão → registrando (ícone troca com blur) → concluído (fica verde, pulsa e mostra o check).
 */
export default function CompleteAction({ busy, error, completedAt, onComplete }: Props) {
  const state = completedAt ? 'done' : busy ? 'busy' : error ? 'error' : 'idle'
  return <div className="complete-cta" data-state={state}>
    {completedAt
      ? <div className="complete-cta-done" role="status">
          <span className="complete-check" aria-hidden="true"><Check size={22} weight="bold" /></span>
          <span className="complete-cta-copy"><strong>Treino concluído!</strong><small>Registrado em {formatDateTime(completedAt)}. Seu personal já pode ver.</small></span>
        </div>
      : <button className="complete-cta-button" type="button" onClick={onComplete} disabled={busy} aria-busy={busy}>
          <SwapIcon active={busy ? 'busy' : 'idle'} icons={{ idle: <CheckCircle size={22} weight="bold" />, busy: <span className="spinner" /> }} />
          <span>{busy ? 'Registrando...' : error ? 'Tentar novamente' : 'Concluir treino'}</span>
        </button>}
  </div>
}

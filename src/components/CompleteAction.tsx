import { Check, CheckCircle } from '@phosphor-icons/react'
import { formatDateTime } from '../utils/format'
import SwapIcon from './SwapIcon'

type Props = {
  busy: boolean
  error: string
  completedAt: string | null
  onComplete: () => void
  /** Texto do botão (v0.1.8: "Finalizar treino" ao fim da execução por exercício). */
  label?: string
  /** Botão indisponível (ex.: ainda há exercícios pendentes); o motivo vai em `hint`. */
  disabled?: boolean
  hint?: string
}

/**
 * Concluir treino como um único elemento que muda de estado no lugar:
 * botão → registrando (ícone troca com blur) → concluído (fica verde, pulsa e mostra o check).
 */
export default function CompleteAction({ busy, error, completedAt, onComplete, label = 'Concluir treino', disabled = false, hint }: Props) {
  const state = completedAt ? 'done' : busy ? 'busy' : error ? 'error' : 'idle'
  return <div className="complete-cta" data-state={state}>
    {completedAt
      ? <div className="complete-cta-done" role="status">
          <span className="complete-check" aria-hidden="true"><Check size={22} weight="bold" /></span>
          <span className="complete-cta-copy"><strong>Treino concluído!</strong><small>Registrado em {formatDateTime(completedAt)}. Seu personal já pode ver.</small></span>
        </div>
      : <>
          <button className="complete-cta-button" type="button" onClick={onComplete} disabled={busy || disabled} aria-busy={busy} aria-describedby={hint ? 'complete-hint' : undefined}>
            <SwapIcon active={busy ? 'busy' : 'idle'} icons={{ idle: <CheckCircle size={22} weight="bold" />, busy: <span className="spinner" /> }} />
            <span>{busy ? 'Registrando...' : error ? 'Tentar novamente' : label}</span>
          </button>
          {hint && <small className="complete-hint" id="complete-hint">{hint}</small>}
        </>}
  </div>
}

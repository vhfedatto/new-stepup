import { ArrowClockwise, WarningCircle } from '@phosphor-icons/react'
import { ReactNode } from 'react'

type Props =
  | { kind: 'loading'; text?: string }
  | { kind: 'error'; text: string; onRetry?: () => void; action?: ReactNode }
  | { kind: 'empty'; title: string; text?: string; icon?: ReactNode; action?: ReactNode }

/** Estados de tela padronizados: carregando, erro (com "Tentar novamente") e vazio (com próxima ação). */
export default function StateMessage(props: Props) {
  if (props.kind === 'loading') {
    return <div className="state-message" aria-busy="true">
      <span className="state-loading"><span className="spinner" aria-hidden="true" />{props.text ?? 'Carregando...'}</span>
    </div>
  }
  if (props.kind === 'error') {
    return <div className="state-message error-state" role="alert">
      <WarningCircle size={28} weight="duotone" aria-hidden="true" />
      <p>{props.text}</p>
      {(props.onRetry || props.action) && <div className="state-actions">
        {props.onRetry && <button className="button secondary" type="button" onClick={props.onRetry}><ArrowClockwise size={18} />Tentar novamente</button>}
        {props.action}
      </div>}
    </div>
  }
  return <div className="state-message">
    {props.icon && <span className="state-icon" aria-hidden="true">{props.icon}</span>}
    <h2>{props.title}</h2>
    {props.text && <p>{props.text}</p>}
    {props.action}
  </div>
}

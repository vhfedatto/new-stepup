import { ArrowClockwise, WarningCircle } from '@phosphor-icons/react'
import { ReactNode } from 'react'

type Props =
  | { kind: 'loading'; text?: string; rows?: number }
  | { kind: 'error'; text: string; onRetry?: () => void; action?: ReactNode }
  | { kind: 'empty'; title: string; text?: string; icon?: ReactNode; action?: ReactNode }

/** Ilustração dos estados vazios: degraus da marca + ícone do contexto. */
function EmptyArt({ icon }: { icon?: ReactNode }) {
  return <span className="empty-art" aria-hidden="true">
    <svg viewBox="0 0 120 90" className="empty-art-shape">
      <circle cx="60" cy="46" r="38" className="empty-art-blob" />
      <path d="M22 78H44V64H66V50H88V36" className="empty-art-steps" />
      <circle cx="96" cy="26" r="6" className="empty-art-goal" />
    </svg>
    {icon && <span className="empty-art-icon">{icon}</span>}
  </span>
}

/** Estados de tela padronizados: carregando (esqueleto), erro (com "Tentar novamente") e vazio (ilustração + próxima ação). */
export default function StateMessage(props: Props) {
  if (props.kind === 'loading') {
    return <div className="skeleton-list" aria-busy="true">
      <span className="visually-hidden">{props.text ?? 'Carregando...'}</span>
      {Array.from({ length: props.rows ?? 3 }, (_, i) => <span className="skeleton-row" key={i} aria-hidden="true">
        <span className="skeleton-block skeleton-avatar" /><span className="skeleton-lines"><span className="skeleton-block" /><span className="skeleton-block short" /></span>
      </span>)}
    </div>
  }
  if (props.kind === 'error') {
    return <div className="state-message error-state state-enter" role="alert">
      <WarningCircle size={30} weight="duotone" aria-hidden="true" />
      <p>{props.text}</p>
      {(props.onRetry || props.action) && <div className="state-actions">
        {props.onRetry && <button className="button secondary" type="button" onClick={props.onRetry}><ArrowClockwise size={18} />Tentar novamente</button>}
        {props.action}
      </div>}
    </div>
  }
  return <div className="state-message empty-state state-enter">
    <EmptyArt icon={props.icon} />
    <h2>{props.title}</h2>
    {props.text && <p>{props.text}</p>}
    {props.action}
  </div>
}

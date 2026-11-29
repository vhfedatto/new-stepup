import { Check, X } from '@phosphor-icons/react'
import { ReactNode } from 'react'
import { formatDate } from '../utils/format'
import StudentAvatar from './StudentAvatar'

/**
 * Convite de vínculo recebido pelo aluno (personal ou nutricionista). Divulgação mínima do outro lado:
 * nome, @username e, para nutricionista, o registro autodeclarado.
 */
export default function InviteCard({ name, username, role, createdAt, text, extra, busy, disabled, onAccept, onDecline }: {
  name: string | null; username: string | null; role: string; createdAt: string; text: string; extra?: ReactNode
  busy: boolean; disabled: boolean; onAccept: () => void; onDecline: () => void
}) {
  return <li className="request-card">
    <StudentAvatar name={name ?? '?'} />
    <div className="request-copy">
      <strong>{name}</strong>
      <small>{role} · @{username} · enviado em {formatDate(createdAt)}</small>
      {extra}
      <p>{text}</p>
    </div>
    <div className="request-actions">
      <button className="button secondary" type="button" onClick={onDecline} disabled={disabled}><X size={17} weight="bold" />Recusar</button>
      <button className="button" type="button" onClick={onAccept} disabled={disabled} aria-busy={busy}>
        {busy ? <span className="spinner" aria-hidden="true" /> : <Check size={17} weight="bold" />}Aceitar
      </button>
    </div>
  </li>
}

/** Texto padrão do registro profissional: sempre identificado como autodeclarado. */
export function registrationText(registration: string | null) {
  return registration ? `Registro informado: ${registration} (autodeclarado, não verificado pelo StepUp)` : 'Registro profissional não informado'
}

import { ReactNode } from 'react'

type Props = { busy: boolean; label: ReactNode; busyLabel: string; disabled?: boolean; className?: string }

/** Botão principal de formulário: desabilita durante o envio (sem envio duplicado) e mostra o progresso. */
export default function SubmitButton({ busy, label, busyLabel, disabled = false, className = '' }: Props) {
  return <button className={`button ${className}`.trim()} type="submit" disabled={busy || disabled} aria-busy={busy}>
    {busy && <span className="spinner" aria-hidden="true" />}
    {busy ? busyLabel : label}
  </button>
}

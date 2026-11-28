import { useCallback, useEffect, useId, useRef, useState } from 'react'

export type ConfirmOptions = {
  title: string
  message?: string
  confirmLabel: string
  cancelLabel?: string
  /** danger = ação destrutiva (excluir, desativar, descartar). */
  tone?: 'danger' | 'default'
}

type DialogProps = ConfirmOptions & { onClose: (confirmed: boolean) => void }

/**
 * Confirmação leve sobre o <dialog> nativo: foco preso no modal, Esc cancela,
 * foco inicial em "Cancelar" (o caminho seguro) e devolvido ao elemento de origem ao fechar.
 */
function ConfirmDialog({ title, message, confirmLabel, cancelLabel = 'Cancelar', tone = 'default', onClose }: DialogProps) {
  const ref = useRef<HTMLDialogElement>(null)
  const titleId = useId()
  const messageId = useId()
  // Capturado no primeiro render, antes de o modal roubar o foco.
  const opener = useRef(document.activeElement as HTMLElement | null)

  useEffect(() => {
    const dialog = ref.current
    if (dialog && !dialog.open) dialog.showModal()
    const origin = opener.current
    return () => { if (origin?.isConnected) origin.focus() }
  }, [])

  function finish(confirmed: boolean) {
    ref.current?.close()
    onClose(confirmed)
  }

  return <dialog
    ref={ref}
    className="confirm-dialog"
    aria-labelledby={titleId}
    aria-describedby={message ? messageId : undefined}
    onCancel={event => { event.preventDefault(); finish(false) }}
    onClick={event => { if (event.target === ref.current) finish(false) }}
  >
    <div className="confirm-dialog-body">
      <h2 id={titleId}>{title}</h2>
      {message && <p id={messageId}>{message}</p>}
      <div className="confirm-dialog-actions">
        <button className="button secondary" type="button" autoFocus onClick={() => finish(false)}>{cancelLabel}</button>
        <button className={`button${tone === 'danger' ? ' button-danger' : ''}`} type="button" onClick={() => finish(true)}>{confirmLabel}</button>
      </div>
    </div>
  </dialog>
}

/** const [confirm, dialog] = useConfirm(); if (await confirm({...})) ...; e renderize {dialog}. */
export function useConfirm() {
  const [pending, setPending] = useState<(ConfirmOptions & { resolve: (value: boolean) => void }) | null>(null)

  const confirm = useCallback((options: ConfirmOptions) => new Promise<boolean>(resolve => setPending({ ...options, resolve })), [])

  const dialog = pending
    ? <ConfirmDialog {...pending} onClose={confirmed => { pending.resolve(confirmed); setPending(null) }} />
    : null

  return [confirm, dialog] as const
}

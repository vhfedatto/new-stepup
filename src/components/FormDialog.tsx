import { X } from '@phosphor-icons/react'
import { ReactNode, useId, useLayoutEffect, useRef } from 'react'

type Props = {
  title: string
  description?: ReactNode
  onClose: () => void
  children: ReactNode
  /** Bloqueia fechar por Esc/toque fora durante o envio (evita perder a resposta da API). */
  busy?: boolean
}

/**
 * v1.1.1 — formulário em <dialog> nativo (mesmo padrão do ConfirmDialog e do ExerciseDrawer): foco preso,
 * Esc e toque fora fecham, foco devolvido a quem abriu. Folha inferior no celular, cartão central no desktop.
 * Os formulários da ficha deixam de ficar abertos na página: resumo → ação → este diálogo.
 */
export default function FormDialog({ title, description, onClose, children, busy = false }: Props) {
  const ref = useRef<HTMLDialogElement>(null)
  const titleId = useId()
  const descriptionId = useId()
  const opener = useRef(document.activeElement as HTMLElement | null)

  useLayoutEffect(() => {
    const dialog = ref.current
    if (dialog && !dialog.open) dialog.showModal()
    const origin = opener.current
    return () => { if (origin?.isConnected) origin.focus() }
  }, [])

  function close() {
    if (busy) return
    ref.current?.close()
    onClose()
  }

  return <dialog
    ref={ref}
    className="form-dialog"
    aria-labelledby={titleId}
    aria-describedby={description ? descriptionId : undefined}
    onCancel={event => { event.preventDefault(); close() }}
    onClick={event => { if (event.target === ref.current) close() }}
  >
    <div className="form-dialog-body">
      <header className="form-dialog-head">
        <h2 id={titleId}>{title}</h2>
        <button className="icon-button" type="button" onClick={close} disabled={busy} aria-label="Fechar"><X size={20} weight="bold" /></button>
      </header>
      {description && <div id={descriptionId} className="form-dialog-description">{description}</div>}
      {children}
    </div>
  </dialog>
}

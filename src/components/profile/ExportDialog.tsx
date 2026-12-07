import { WarningCircle } from '@phosphor-icons/react'
import { FormEvent, useState } from 'react'
import { ApiError, errorMessage } from '../../services/api'
import { exportMyData } from '../../services/history'
import FormDialog from '../FormDialog'
import SubmitButton from '../SubmitButton'

/**
 * v0.1.2 — exportação dos dados do titular. Pede a senha atual (confirma a identidade) e avisa que o
 * arquivo é sensível. Não é um backup restaurável (não existe importação).
 */
export default function ExportDialog({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (busy) return
    if (!password) { setError('Informe sua senha para confirmar.'); return }
    setBusy(true)
    setError('')
    try {
      const { blob, filename } = await exportMyData(password)
      const url = URL.createObjectURL(blob)
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.download = filename
      document.body.appendChild(anchor)
      anchor.click()
      anchor.remove()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
      onDone()
    } catch (err) {
      setError(err instanceof ApiError && err.fieldErrors?.password ? err.fieldErrors.password : errorMessage(err, 'Não foi possível gerar o arquivo.'))
      setBusy(false)
    }
  }

  return <FormDialog title="Exportar meus dados" onClose={onClose} busy={busy}
    description={<span className="export-warning"><WarningCircle size={18} weight="duotone" aria-hidden="true" />O arquivo tem dados pessoais e de saúde (medidas, anamnese, treinos). Guarde em local seguro e não compartilhe. Ele não é um backup para restaurar no StepUp.</span>}>
    <form className="dialog-form" onSubmit={submit} noValidate>
      <div className="field">
        <label htmlFor="export-password">Sua senha</label>
        <input id="export-password" type="password" autoComplete="current-password" value={password} onChange={e => setPassword(e.target.value)} disabled={busy} autoFocus aria-invalid={Boolean(error)} />
      </div>
      {error && <p className="form-error" role="alert">{error}</p>}
      <div className="dialog-actions">
        <button className="button secondary" type="button" onClick={onClose} disabled={busy}>Cancelar</button>
        <SubmitButton busy={busy} label="Baixar arquivo" busyLabel="Gerando..." />
      </div>
    </form>
  </FormDialog>
}

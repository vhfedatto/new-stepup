import { FormEvent, useState } from 'react'
import { Account, updateAccount } from '../../services/account'
import { ApiError, errorMessage } from '../../services/api'
import { goalLabel, Profile, ProfileInput, TrainingGoal, updateMyProfile } from '../../services/profile'
import { formatDate } from '../../utils/format'
import FormDialog from '../FormDialog'
import SubmitButton from '../SubmitButton'
import { age, formatBirthDate, GoalAndBirthFields, today } from './ProfileParts'

const USERNAME = /^[a-z0-9][a-z0-9._]{1,28}[a-z0-9]$/
const normalizeUsername = (raw: string) => raw.trim().replace(/^@/, '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
const USERNAME_RULE = 'Use 3 a 30 letras minúsculas, números, ponto ou sublinhado, começando e terminando com letra ou número.'

/** Dados pessoais/da conta em leitura (v1.1.1). Campos da ficha só aparecem para o aluno. */
export function AccountDetails({ account, profile }: { account: Account; profile?: Profile }) {
  return <dl className="account-details">
    <div><dt>Nome</dt><dd>{account.name}</dd></div>
    <div><dt>Username</dt><dd>@{account.username}</dd></div>
    <div><dt>E-mail</dt><dd>{account.email}<small>É o seu login; não é alterado por aqui.</small></dd></div>
    {profile && <div><dt>Data de nascimento</dt><dd>{profile.birthDate ? `${formatBirthDate(profile.birthDate)} · ${age(profile.birthDate)} anos` : 'Não informada'}</dd></div>}
    {profile && <div><dt>Objetivo</dt><dd>{goalLabel(profile.goal) ?? 'Não informado'}</dd></div>}
    <div><dt>Conta</dt><dd>{account.role === 'STUDENT' ? 'Aluno' : account.role === 'NUTRITIONIST' ? 'Nutricionista' : 'Personal Trainer'}<small>desde {formatDate(account.createdAt)}</small></dd></div>
  </dl>
}

/**
 * Edição dos próprios dados (v1.1.1): nome e @username (PUT /account) e, para o aluno, objetivo e
 * nascimento (PUT /me/profile). Só envia o que mudou. E-mail e papel não são editáveis aqui.
 */
export function AccountDialog({ account, profile, onSaved, onClose }: { account: Account; profile?: Profile; onSaved: (account: Account, profile?: Profile) => void; onClose: () => void }) {
  const [name, setName] = useState(account.name)
  const [username, setUsername] = useState(account.username)
  const [goal, setGoal] = useState(profile?.goal ?? '')
  const [birthDate, setBirthDate] = useState(profile?.birthDate ?? '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [fieldError, setFieldError] = useState<{ name?: string; username?: string }>({})

  const normalized = normalizeUsername(username)
  const accountDirty = name.trim() !== account.name || normalized !== account.username
  const profileDirty = !!profile && (goal !== (profile.goal ?? '') || birthDate !== (profile.birthDate ?? ''))

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (busy) return
    const errors: typeof fieldError = {}
    if (!name.trim()) errors.name = 'Informe o nome.'
    else if (name.trim().length > 120) errors.name = 'Nome com no máximo 120 caracteres.'
    if (normalized !== account.username && !USERNAME.test(normalized)) errors.username = USERNAME_RULE
    setFieldError(errors)
    if (errors.name || errors.username) return
    if (birthDate && birthDate >= today()) { setError('A data de nascimento deve estar no passado.'); return }
    setBusy(true)
    setError('')
    try {
      const nextAccount = accountDirty ? await updateAccount({ name: name.trim(), username: normalized }) : account
      const input: ProfileInput = { goal: (goal || null) as TrainingGoal | null, birthDate: birthDate || null }
      const nextProfile = profileDirty ? await updateMyProfile(input) : profile
      onSaved(nextAccount, nextProfile)
      onClose()
    } catch (err) {
      if (err instanceof ApiError && err.status === 400 && normalized !== account.username) setFieldError({ username: `Username indisponível ou reservado. ${USERNAME_RULE}` })
      else setError(errorMessage(err, 'Não foi possível salvar seus dados.'))
      setBusy(false)
    }
  }

  return <FormDialog title={profile ? 'Editar informações pessoais' : 'Editar perfil'} onClose={onClose} busy={busy}>
    <form className="dialog-form" onSubmit={submit} noValidate>
      <div className="field">
        <label htmlFor="account-name">Nome</label>
        <input id="account-name" value={name} maxLength={120} autoComplete="name" onChange={event => setName(event.target.value)} disabled={busy} aria-invalid={!!fieldError.name} aria-describedby={fieldError.name ? 'account-name-error' : undefined} />
        {fieldError.name && <small id="account-name-error" className="field-error">{fieldError.name}</small>}
      </div>
      <div className="field">
        <label htmlFor="account-username">Username</label>
        <div className="input-prefix"><span aria-hidden="true">@</span>
          <input id="account-username" value={username} maxLength={31} autoCapitalize="none" autoCorrect="off" spellCheck={false} onChange={event => setUsername(event.target.value)} disabled={busy} aria-invalid={!!fieldError.username} aria-describedby="account-username-hint" />
        </div>
        <small id="account-username-hint" className={fieldError.username ? 'field-error' : 'field-hint'}>{fieldError.username ?? 'Personais encontram você por este @ para enviar convites.'}</small>
      </div>
      {profile && <GoalAndBirthFields idPrefix="account" goal={goal} birthDate={birthDate} onGoal={setGoal} onBirthDate={setBirthDate} disabled={busy} />}
      <p className="field-hint">E-mail: {account.email} (login, não editável aqui).</p>
      {error && <p className="form-error" role="alert">{error}</p>}
      <div className="dialog-actions">
        <button className="button secondary" type="button" onClick={onClose} disabled={busy}>Cancelar</button>
        <SubmitButton busy={busy} label="Salvar" busyLabel="Salvando..." disabled={!accountDirty && !profileDirty} />
      </div>
    </form>
  </FormDialog>
}

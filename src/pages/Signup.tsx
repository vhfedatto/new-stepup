import { Barbell, Eye, EyeSlash, Heartbeat, UserCircle } from '@phosphor-icons/react'
import { FormEvent, ReactNode, useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import AppLogo from '../components/AppLogo'
import SubmitButton from '../components/SubmitButton'
import { ApiError } from '../services/api'
import { AccountType, getSession, register } from '../services/auth'
import { homePathFor } from '../services/session'

type Field = 'name' | 'email' | 'username' | 'password' | 'passwordConfirmation' | 'accountType'

const USERNAME = /^[a-z0-9][a-z0-9._]{1,28}[a-z0-9]$/
const RESERVED = ['admin', 'administrador', 'root', 'suporte', 'support', 'sistema', 'system', 'api', 'me', 'null', 'undefined',
  'personal', 'aluno', 'student', 'help', 'ajuda', 'login', 'settings', 'ajustes']
const stripAccents = (value: string) => value.normalize('NFD').replace(/[̀-ͯ]/g, '')
const normalizeUsername = (raw: string) => stripAccents(raw.trim().replace(/^@/, '')).toLowerCase()

/** Sugestão a partir do nome (mesma regra do backend: primeiro.ultimo). O usuário pode trocar. */
function suggestUsername(name: string) {
  const parts = stripAccents(name).toLowerCase().replace(/[^a-z0-9 ]/g, ' ').trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return ''
  return (parts.length === 1 ? parts[0] : `${parts[0]}.${parts[parts.length - 1]}`).slice(0, 26)
}

const TYPES: { value: AccountType; title: string; text: string; icon: ReactNode }[] = [
  { value: 'STUDENT', title: 'Sou aluno', text: 'Recebo treinos e acompanho minha evolução.', icon: <UserCircle size={24} weight="duotone" /> },
  { value: 'PERSONAL', title: 'Sou personal trainer', text: 'Monto treinos e acompanho meus alunos.', icon: <Barbell size={24} weight="duotone" /> },
]

/**
 * v1.1.2 — cadastro público. A conta é criada no backend (PostgreSQL, senha com BCrypt) e a sessão vem da
 * mesma API do login. Só STUDENT e PERSONAL podem se cadastrar; nenhum dado físico é pedido agora.
 */
export default function Signup() {
  const navigate = useNavigate()
  const [form, setForm] = useState({ name: '', email: '', username: '', password: '', passwordConfirmation: '' })
  const [accountType, setAccountType] = useState<AccountType | null>(null)
  const [usernameTouched, setUsernameTouched] = useState(false)
  const [errors, setErrors] = useState<Partial<Record<Field, string>>>({})
  const [formError, setFormError] = useState('')
  const [busy, setBusy] = useState(false)
  const [showPassword, setShowPassword] = useState(false)
  const submitted = useRef(false)

  useEffect(() => {
    const session = getSession()
    if (session) navigate(homePathFor(session.user.role), { replace: true })
  }, [navigate])

  function change(field: keyof typeof form, value: string) {
    setForm(current => {
      const next = { ...current, [field]: value }
      if (field === 'name' && !usernameTouched) next.username = suggestUsername(value)
      return next
    })
    if (errors[field]) setErrors(current => ({ ...current, [field]: undefined }))
  }

  function validate() {
    const next: Partial<Record<Field, string>> = {}
    const username = normalizeUsername(form.username)
    if (form.name.trim().length < 2) next.name = 'Informe seu nome.'
    if (!/^\S+@\S+\.\S+$/.test(form.email.trim())) next.email = 'Digite um e-mail válido.'
    if (!USERNAME.test(username) || RESERVED.includes(username) || username.startsWith('stepup')) next.username = 'Use 3 a 30 letras minúsculas, números, ponto ou sublinhado, começando e terminando com letra ou número.'
    if (form.password.length < 8 || form.password.length > 72) next.password = 'A senha deve ter entre 8 e 72 caracteres.'
    else if (!/\p{L}/u.test(form.password) || !/\d/.test(form.password)) next.password = 'Use letras e números na senha.'
    if (form.passwordConfirmation !== form.password) next.passwordConfirmation = 'As senhas não coincidem.'
    if (!accountType) next.accountType = 'Escolha o tipo de conta.'
    return next
  }

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (busy || submitted.current) return // proteção contra envio repetido
    setFormError('')
    const found = validate()
    setErrors(found)
    if (Object.keys(found).length > 0) {
      document.getElementById(`signup-${Object.keys(found)[0]}`)?.focus()
      return
    }
    setBusy(true)
    submitted.current = true
    try {
      const session = await register({ ...form, name: form.name.trim(), email: form.email.trim(), username: normalizeUsername(form.username), accountType: accountType! })
      const student = session.user.role === 'STUDENT'
      navigate(student ? '/my-profile' : '/dashboard', {
        replace: true,
        state: {
          feedback: student
            ? `Conta criada. Seu @ é ${session.user.username}: compartilhe com seu personal para receber o convite. Complete seus dados quando quiser.`
            : 'Conta criada. Comece cadastrando um aluno ou vinculando quem já tem conta pelo @username.',
        },
      })
    } catch (err) {
      submitted.current = false
      if (err instanceof ApiError && Object.keys(err.fieldErrors).length > 0) {
        setErrors(err.fieldErrors as Partial<Record<Field, string>>)
        setFormError(err.status === 409 ? (err.fieldErrors.email ?? err.fieldErrors.username ?? err.message) : 'Revise os campos destacados.')
      } else {
        setFormError(err instanceof Error ? err.message : 'Não foi possível criar a conta.')
      }
      setBusy(false)
    }
  }

  const fieldProps = (field: Field) => ({
    id: `signup-${field}`,
    disabled: busy,
    'aria-invalid': errors[field] ? true : undefined,
    'aria-describedby': errors[field] ? `signup-${field}-error` : undefined,
  })
  const fieldError = (field: Field) => errors[field] && <span className="field-error" id={`signup-${field}-error`}>{errors[field]}</span>

  return <main className="auth-shell">
    <section className="auth-visual">
      <svg className="auth-steps" viewBox="0 0 400 300" aria-hidden="true" focusable="false">
        <path d="M20 280H110V210H200V140H290V70" />
        <circle cx="338" cy="44" r="22" />
      </svg>
      <div className="auth-visual-content">
        <AppLogo link={false} />
        <h1>Evolução que se constrói em movimento.</h1>
        <div className="auth-visual-caption"><Heartbeat size={20} weight="duotone" /> Treino próximo. Progresso constante.</div>
      </div>
    </section>
    <section className="auth-form-side">
      <div className="auth-card">
        <div className="auth-form-logo"><AppLogo link={false} /></div>
        <h2>Criar conta</h2>
        <p className="intro">Leva menos de um minuto. Medidas e ficha ficam para depois.</p>
        <form onSubmit={submit} noValidate>
          <fieldset className="account-type" aria-describedby={errors.accountType ? 'signup-accountType-error' : undefined}>
            <legend>Tipo de conta</legend>
            {TYPES.map((type, index) => <label key={type.value} className={`account-type-option${accountType === type.value ? ' selected' : ''}`}>
              <input type="radio" name="accountType" value={type.value} id={index === 0 ? 'signup-accountType' : undefined}
                checked={accountType === type.value} disabled={busy}
                onChange={() => { setAccountType(type.value); setErrors(current => ({ ...current, accountType: undefined })) }} />
              {type.icon}
              <span><strong>{type.title}</strong><small>{type.text}</small></span>
            </label>)}
            {fieldError('accountType')}
          </fieldset>

          <label htmlFor="signup-name">Nome</label>
          <input {...fieldProps('name')} value={form.name} maxLength={120} autoComplete="name" onChange={event => change('name', event.target.value)} />
          {fieldError('name')}

          <label htmlFor="signup-email">E-mail</label>
          <input {...fieldProps('email')} type="email" value={form.email} maxLength={160} autoComplete="email" onChange={event => change('email', event.target.value)} />
          {fieldError('email')}

          <label htmlFor="signup-username">Username</label>
          <div className="input-prefix"><span aria-hidden="true">@</span>
            <input {...fieldProps('username')} value={form.username} maxLength={31} autoCapitalize="none" autoCorrect="off" spellCheck={false} autoComplete="username"
              onChange={event => { setUsernameTouched(true); change('username', event.target.value) }} />
          </div>
          {errors.username ? fieldError('username') : <span className="field-hint">É como personais encontram você para enviar convites.</span>}

          <label htmlFor="signup-password">Senha</label>
          <div className="input-wrap">
            <input {...fieldProps('password')} className="password-input" type={showPassword ? 'text' : 'password'} value={form.password} maxLength={72} autoComplete="new-password" onChange={event => change('password', event.target.value)} />
            <button className="icon-button password-toggle" type="button" aria-label={showPassword ? 'Ocultar senha' : 'Mostrar senha'} onClick={() => setShowPassword(value => !value)} disabled={busy}>{showPassword ? <EyeSlash size={20} /> : <Eye size={20} />}</button>
          </div>
          {errors.password ? fieldError('password') : <span className="field-hint">Mínimo de 8 caracteres, com letras e números.</span>}

          <label htmlFor="signup-passwordConfirmation">Confirmar senha</label>
          <input {...fieldProps('passwordConfirmation')} type={showPassword ? 'text' : 'password'} value={form.passwordConfirmation} maxLength={72} autoComplete="new-password" onChange={event => change('passwordConfirmation', event.target.value)} />
          {fieldError('passwordConfirmation')}

          {formError && <div className="form-error" role="alert">{formError}</div>}
          <SubmitButton busy={busy} label="Criar conta" busyLabel="Criando conta..." />
        </form>
        <p className="auth-switch">Já tem conta? <Link to="/login">Entrar</Link></p>
      </div>
    </section>
  </main>
}

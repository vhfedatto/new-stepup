import { Eye, EyeSlash, Heartbeat } from '@phosphor-icons/react'
import { FormEvent, useEffect, useState } from 'react'
import { Link, Location, useLocation, useNavigate } from 'react-router-dom'
import AppLogo from '../components/AppLogo'
import SubmitButton from '../components/SubmitButton'
import { developmentAccounts, getSession, login } from '../services/auth'
import { homePathFor, Role } from '../services/session'

type LoginState = { from?: Location; expired?: boolean } | null

/** Volta para a página que pediu login, se ela for da área do papel que entrou. */
function destinationFor(role: Role, state: LoginState) {
  const from = state?.from?.pathname
  const areaOf = (path: string) => path.startsWith('/my-') ? 'STUDENT' : path.startsWith('/nutrition') ? 'NUTRITIONIST' : path === '/settings' ? role : 'PERSONAL'
  if (from && from !== '/login' && areaOf(from) === role) return from + (state?.from?.search ?? '')
  return homePathFor(role)
}

export default function Login() {
  const navigate = useNavigate()
  const state = useLocation().state as LoginState
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState(state?.expired ? 'Sua sessão expirou. Entre novamente.' : '')
  const [loading, setLoading] = useState(false)
  const [showPassword, setShowPassword] = useState(false)

  useEffect(() => {
    const session = getSession()
    if (session) navigate(homePathFor(session.user.role), { replace: true })
  }, [navigate])

  async function submit(event: FormEvent) {
    event.preventDefault()
    setError('')
    if (!email.trim() || !password) return setError('Preencha e-mail e senha.')
    if (!/^\S+@\S+\.\S+$/.test(email)) return setError('Digite um e-mail válido.')
    setLoading(true)
    try {
      const session = await login(email, password)
      navigate(destinationFor(session.user.role, state), { replace: true })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível entrar.')
    } finally {
      setLoading(false)
    }
  }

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
        <h2>Entrar no StepUp</h2>
        <p className="intro">Acesse seu espaço de acompanhamento.</p>
        <form onSubmit={submit} noValidate>
          <label htmlFor="email">E-mail</label>
          <input id="email" type="email" value={email} onChange={event => setEmail(event.target.value)} autoComplete="email" disabled={loading} />
          <label htmlFor="password">Senha</label>
          <div className="input-wrap">
            <input className="password-input" id="password" type={showPassword ? 'text' : 'password'} value={password} onChange={event => setPassword(event.target.value)} autoComplete="current-password" disabled={loading} />
            <button className="icon-button password-toggle" type="button" aria-label={showPassword ? 'Ocultar senha' : 'Mostrar senha'} onClick={() => setShowPassword(value => !value)} disabled={loading}>{showPassword ? <EyeSlash size={20} /> : <Eye size={20} />}</button>
          </div>
          {error && <div className="form-error" role="alert">{error}</div>}
          <SubmitButton busy={loading} label="Entrar" busyLabel="Entrando..." />
        </form>
        <p className="auth-switch">Ainda não tem conta? <Link to="/signup">Criar conta</Link></p>
        {developmentAccounts.length > 0 && <aside className="development-hint">
          <strong>Acesso de desenvolvimento (seed do backend)</strong>
          {developmentAccounts.map(account => <button key={account.email} type="button" className="development-account" onClick={() => { setEmail(account.email); setPassword(account.password); setError('') }} disabled={loading}>
            {account.label}: {account.email} / {account.password}
          </button>)}
        </aside>}
      </div>
    </section>
  </main>
}

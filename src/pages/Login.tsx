import { Eye, EyeSlash, Heartbeat } from '@phosphor-icons/react'
import { FormEvent, useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import AppLogo from '../components/AppLogo'
import { developmentCredentials, getSession, login } from '../services/auth'

export default function Login() {
  const navigate = useNavigate()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [showPassword, setShowPassword] = useState(false)

  useEffect(() => { if (getSession()) navigate('/dashboard', { replace: true }) }, [navigate])

  async function submit(event: FormEvent) {
    event.preventDefault()
    setError('')
    if (!email.trim() || !password) return setError('Preencha e-mail e senha.')
    if (!/^\S+@\S+\.\S+$/.test(email)) return setError('Digite um e-mail válido.')
    setLoading(true)
    try {
      await login(email, password)
      navigate('/dashboard', { replace: true })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível entrar.')
    } finally {
      setLoading(false)
    }
  }

  return <main className="auth-shell">
    <section className="auth-visual">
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
          <button className="button" type="submit" disabled={loading}>{loading ? 'Entrando...' : 'Entrar'}</button>
        </form>
        <aside className="development-hint"><strong>Acesso de desenvolvimento</strong><span>{developmentCredentials.email}</span><span>{developmentCredentials.password}</span></aside>
      </div>
    </section>
  </main>
}

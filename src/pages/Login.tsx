import { FormEvent, useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { developmentCredentials, getSession, login } from '../services/auth'

export default function Login() {
  const navigate = useNavigate()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  useEffect(() => { if (getSession()) navigate('/dashboard', { replace: true }) }, [navigate])
  async function submit(event: FormEvent) { event.preventDefault(); setError(''); if (!email.trim() || !password) return setError('Preencha e-mail e senha.'); if (!/^\S+@\S+\.\S+$/.test(email)) return setError('Digite um e-mail válido.'); setLoading(true); try { await login(email, password); navigate('/dashboard', { replace: true }) } catch (err) { setError(err instanceof Error ? err.message : 'Não foi possível entrar.') } finally { setLoading(false) } }
  return <section className="placeholder auth-card"><p className="eyebrow">Bem-vindo ao StepUp</p><h1>Login</h1><p>Entre para acessar sua área.</p><form onSubmit={submit} noValidate><label htmlFor="email">E-mail</label><input id="email" type="email" value={email} onChange={e => setEmail(e.target.value)} autoComplete="email" disabled={loading} /><label htmlFor="password">Senha</label><input id="password" type="password" value={password} onChange={e => setPassword(e.target.value)} autoComplete="current-password" disabled={loading} />{error && <div className="form-error" role="alert">{error}</div>}<button className="button" type="submit" disabled={loading}>{loading ? 'Entrando...' : 'Entrar'}</button></form><aside className="development-hint"><strong>Credenciais de desenvolvimento</strong><span>{developmentCredentials.email}</span><span>{developmentCredentials.password}</span></aside></section>
}

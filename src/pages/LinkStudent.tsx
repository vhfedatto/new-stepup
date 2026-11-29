import { At, Clock, PaperPlaneTilt, X } from '@phosphor-icons/react'
import { FormEvent, useEffect, useRef, useState } from 'react'
import BackLink from '../components/BackLink'
import FeedbackBanner, { Feedback } from '../components/FeedbackBanner'
import SectionHeader from '../components/SectionHeader'
import StateMessage from '../components/StateMessage'
import StudentAvatar from '../components/StudentAvatar'
import SubmitButton from '../components/SubmitButton'
import { errorMessage } from '../services/api'
import { cancelLinkRequest, LinkRequestStatus, listSentRequests, requestLink, SentRequest } from '../services/links'
import { cancelNutritionRequest, listNutritionSentRequests, requestNutritionLink } from '../services/nutrition'
import { formatDate } from '../utils/format'

const USERNAME = /^@?[a-zA-Z0-9][a-zA-Z0-9._]{1,28}[a-zA-Z0-9]$/

const STATUS: Record<LinkRequestStatus, { label: string; tone: string }> = {
  PENDING: { label: 'Aguardando', tone: 'chip-warning' },
  ACCEPTED: { label: 'Aceito', tone: 'chip-done' },
  DECLINED: { label: 'Recusado', tone: '' },
  CANCELLED: { label: 'Cancelado', tone: '' },
}

/** Mesmo fluxo para as duas finalidades (v0.1.1); muda só a API e os textos. */
const VARIANTS = {
  training: {
    back: { to: '/students', label: 'Alunos' },
    subtitle: 'Para quem já tem conta no StepUp. Ele precisa aceitar o convite.',
    sentText: 'O aluno aceita pelo app, em Perfil.',
    request: requestLink, list: listSentRequests, cancel: cancelLinkRequest,
  },
  nutrition: {
    back: { to: '/nutrition/clients', label: 'Alunos' },
    subtitle: 'O aluno aceita pelo app e decide, parte por parte, o que você poderá ver.',
    sentText: 'O aluno aceita pelo app, em Perfil ou Nutrição.',
    request: requestNutritionLink, list: listNutritionSentRequests, cancel: cancelNutritionRequest,
  },
}

/**
 * Vincular aluno que já tem conta (v0.1.8): o profissional envia um convite para o @username e o aluno
 * aceita no app. Nenhum dado do aluno é exposto antes do aceite (nem e-mail, nem se a conta existe).
 * v0.1.1: também usado pelo nutricionista (variant="nutrition").
 */
export default function LinkStudent({ variant = 'training' }: { variant?: keyof typeof VARIANTS }) {
  const config = VARIANTS[variant]
  const [username, setUsername] = useState('')
  const [fieldError, setFieldError] = useState('')
  const [sending, setSending] = useState(false)
  const [requests, setRequests] = useState<SentRequest[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [reloadKey, setReloadKey] = useState(0)
  const [feedback, setFeedback] = useState<Feedback | null>(null)
  const [cancelling, setCancelling] = useState<number | null>(null)
  const input = useRef<HTMLInputElement>(null)

  useEffect(() => {
    let active = true
    setLoading(true)
    setError('')
    config.list()
      .then(items => { if (active) setRequests(items) })
      .catch(err => { if (active) setError(errorMessage(err, 'Não foi possível carregar os convites.')) })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [reloadKey, config])

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (sending) return
    const value = username.trim()
    if (!USERNAME.test(value)) {
      setFieldError('Informe o @username do aluno (3 a 30 letras, números, ponto ou sublinhado).')
      input.current?.focus()
      return
    }
    setSending(true)
    setFieldError('')
    setFeedback(null)
    try {
      const created = await config.request(value.replace(/^@/, ''))
      setRequests(current => [created, ...current])
      setUsername('')
      setFeedback({ text: `Convite enviado para @${created.student.username}. ${config.sentText}` })
    } catch (err) {
      setFieldError(errorMessage(err, 'Não foi possível enviar o convite.'))
      input.current?.focus()
    } finally {
      setSending(false)
    }
  }

  async function cancel(request: SentRequest) {
    if (cancelling !== null) return
    setCancelling(request.id)
    setFeedback(null)
    try {
      const updated = await config.cancel(request.id)
      setRequests(current => current.map(item => item.id === updated.id ? updated : item))
      setFeedback({ text: 'Convite cancelado.' })
    } catch (err) {
      // 409: o aluno respondeu nesse meio-tempo; recarrega o estado real.
      setFeedback({ text: errorMessage(err, 'Não foi possível cancelar o convite.'), tone: 'error' })
      setReloadKey(key => key + 1)
    } finally {
      setCancelling(null)
    }
  }

  return <section className="page-section form-page">
    <BackLink {...config.back} />
    <form className="form-card" onSubmit={submit} noValidate>
      <div className="form-heading">
        <h1>Vincular aluno existente</h1>
        <p className="form-subtitle">{config.subtitle}</p>
      </div>
      <label htmlFor="link-username">@username do aluno</label>
      <div className="input-with-icon">
        <At size={18} weight="bold" aria-hidden="true" />
        <input id="link-username" ref={input} autoComplete="off" autoCapitalize="none" spellCheck={false} placeholder="ana.martins"
          value={username} onChange={event => { setUsername(event.target.value); setFieldError('') }}
          aria-invalid={Boolean(fieldError)} aria-describedby={fieldError ? 'link-username-error' : 'link-username-hint'} disabled={sending} />
      </div>
      {fieldError
        ? <span className="field-error" id="link-username-error" role="alert">{fieldError}</span>
        : <span className="field-hint" id="link-username-hint">Peça ao aluno o @ que aparece no Perfil dele. A busca por e-mail não é permitida.</span>}
      <div className="form-actions">
        <SubmitButton busy={sending} label={<><PaperPlaneTilt size={18} weight="bold" />Enviar convite</>} busyLabel="Enviando..." />
      </div>
    </form>

    <FeedbackBanner feedback={feedback} onDismiss={() => setFeedback(null)} />

    <section className="home-section">
      <SectionHeader title="Convites enviados" />
      {loading && <StateMessage kind="loading" text="Carregando convites..." rows={2} />}
      {!loading && error && <StateMessage kind="error" text={error} onRetry={() => setReloadKey(key => key + 1)} />}
      {!loading && !error && requests.length === 0 && <div className="side-empty"><Clock size={22} weight="duotone" aria-hidden="true" /><p>Nenhum convite enviado ainda.</p></div>}
      {!loading && !error && requests.length > 0 && <ul className="request-list">
        {requests.map(request => {
          const status = STATUS[request.status]
          return <li key={request.id} className="request-card compact">
            <StudentAvatar name={request.student.name ?? request.student.username ?? '?'} />
            <div className="request-copy">
              <strong>{request.student.name ?? `@${request.student.username}`}</strong>
              <small>@{request.student.username} · {request.respondedAt ? `respondido em ${formatDate(request.respondedAt)}` : `enviado em ${formatDate(request.createdAt)}`}</small>
            </div>
            <span className={`chip ${status.tone}`.trim()}>{status.label}</span>
            {request.status === 'PENDING' && <button className="button secondary danger-text request-cancel" type="button" onClick={() => cancel(request)} disabled={cancelling !== null} aria-label={`Cancelar convite para @${request.student.username}`}>
              {cancelling === request.id ? <span className="spinner" aria-hidden="true" /> : <X size={16} weight="bold" />}<span>Cancelar</span>
            </button>}
          </li>
        })}
      </ul>}
    </section>
  </section>
}

import { TrendUp } from '@phosphor-icons/react'
import { Link } from 'react-router-dom'
import { getSession, homePathFor } from '../services/session'

export default function AppLogo({ link = true }: { link?: boolean }) {
  const content = <><span className="app-brand-mark"><TrendUp size={18} weight="bold" /></span><span>StepUp</span></>
  const role = getSession()?.user.role
  return link ? <Link className="app-brand" to={role ? homePathFor(role) : '/login'} aria-label="StepUp, ir para o início">{content}</Link> : <div className="app-brand">{content}</div>
}

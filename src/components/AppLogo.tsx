import { TrendUp } from '@phosphor-icons/react'
import { Link } from 'react-router-dom'

export default function AppLogo({ link = true }: { link?: boolean }) {
  const content = <><span className="app-brand-mark"><TrendUp size={18} weight="bold" /></span><span>StepUp</span></>
  return link ? <Link className="app-brand" to="/dashboard" aria-label="StepUp, ir para o dashboard">{content}</Link> : <div className="app-brand">{content}</div>
}

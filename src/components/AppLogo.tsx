import { Link } from 'react-router-dom'
import { getSession, homePathFor } from '../services/session'
import BrandMark from './BrandMark'

export default function AppLogo({ link = true }: { link?: boolean }) {
  const content = <><BrandMark /><span className="app-brand-word">Step<span>Up</span></span></>
  const role = getSession()?.user.role
  return link ? <Link className="app-brand" to={role ? homePathFor(role) : '/login'} aria-label="StepUp, ir para o início">{content}</Link> : <div className="app-brand">{content}</div>
}

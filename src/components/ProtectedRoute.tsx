import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { getSession, homePathFor, Role } from '../services/session'

/** Exige sessão válida e, se informado, o papel certo (personal x aluno). */
export default function ProtectedRoute({ role }: { role?: Role }) {
  const location = useLocation()
  const session = getSession()
  if (!session) return <Navigate to="/login" replace state={{ from: location }} />
  if (role && session.user.role !== role) return <Navigate to={homePathFor(session.user.role)} replace />
  return <Outlet />
}

import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { getSession } from '../services/auth'
export default function ProtectedRoute() { const location = useLocation(); return getSession() ? <Outlet /> : <Navigate to="/login" replace state={{ from: location }} /> }

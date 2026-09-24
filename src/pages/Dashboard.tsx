import { useNavigate } from 'react-router-dom'
import { getSession, logout } from '../services/auth'
export default function Dashboard() { const navigate=useNavigate(); const session=getSession(); function handleLogout(){logout();navigate('/login',{replace:true})} return <section className="placeholder"><p className="eyebrow">StepUp</p><h1>Dashboard</h1><p>Você está conectado como <strong>{session?.email}</strong>.</p><button className="button secondary" onClick={handleLogout}>Sair</button></section> }

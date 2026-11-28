import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import App from './App'
import ErrorBoundary from './components/ErrorBoundary'
import { applyPreferences } from './services/preferences'
import './styles/global.css'

applyPreferences()

// useTransitions={false}: a troca de rota é síncrona, o que permite envolvê-la em
// document.startViewTransition (expansão do card para o detalhe, ver components/MorphLink.tsx).
createRoot(document.getElementById('root')!).render(<StrictMode><BrowserRouter useTransitions={false}><ErrorBoundary><App /></ErrorBoundary></BrowserRouter></StrictMode>)

import { Component, ErrorInfo, ReactNode } from 'react'

type Props = { children: ReactNode }
type State = { hasError: boolean }

/** Evita tela branca quando uma resposta inesperada escapar da validação de dados. */
export default class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false }

  static getDerivedStateFromError(): State {
    return { hasError: true }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    if (import.meta.env.DEV) console.error('Erro de renderização no StepUp', error, info)
  }

  render() {
    if (!this.state.hasError) return this.props.children
    return <main className="state-message error-state app-crash-state" role="alert">
      <div>
        <h1>Não foi possível exibir esta tela</h1>
        <p>Os dados recebidos não puderam ser exibidos. Recarregue a página e tente novamente.</p>
        <button className="button" type="button" onClick={() => window.location.reload()}>Recarregar</button>
      </div>
    </main>
  }
}

import { Component, type ReactNode } from 'react'
import { reportClientError } from '../lib/reportError'

// Red de seguridad (14-dic-2026): sin esto, cualquier error de render
// desmontaba toda la app y quedaba la pantalla negra. Ahora se muestra
// un mensaje con reintento, nunca una pantalla muerta.
interface Props { children: ReactNode; resetKey?: string }
interface State { failed: boolean }

export default class ErrorBoundary extends Component<Props, State> {
  state: State = { failed: false }

  static getDerivedStateFromError(): State {
    return { failed: true }
  }

  componentDidCatch(error: unknown) {
    console.error('ErrorBoundary:', error)
    reportClientError(error)
  }

  componentDidUpdate(prev: Props) {
    // Al cambiar de sección, la red se reinicia sola.
    if (prev.resetKey !== this.props.resetKey && this.state.failed) {
      this.setState({ failed: false })
    }
  }

  render() {
    if (!this.state.failed) return this.props.children
    const es = (localStorage.getItem('language') || 'es') === 'es'
    return (
      <div className="p-8 max-w-xl mx-auto text-center">
        <p className="text-4xl mb-4">🛠️</p>
        <h2 className="text-white text-xl font-bold mb-2">
          {es ? 'Algo se trabó en esta pantalla' : 'Something got stuck on this screen'}
        </h2>
        <p className="text-slate-400 mb-6">
          {es
            ? 'Tus datos están a salvo. Reintenta, y si sigue, recarga la app.'
            : 'Your data is safe. Try again, and if it persists, reload the app.'}
        </p>
        <div className="flex gap-3 justify-center flex-wrap">
          <button
            onClick={() => this.setState({ failed: false })}
            className="px-5 py-3 bg-cyan-300 text-[#081426] font-bold rounded-lg hover:bg-cyan-200 transition"
          >
            {es ? 'Reintentar' : 'Try again'}
          </button>
          <button
            onClick={() => window.location.reload()}
            className="px-5 py-3 border border-white/20 text-white font-bold rounded-lg hover:bg-white/10 transition"
          >
            {es ? 'Recargar la app' : 'Reload the app'}
          </button>
        </div>
      </div>
    )
  }
}

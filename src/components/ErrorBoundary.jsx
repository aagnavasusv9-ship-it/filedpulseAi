import { Component } from 'react'

/** Shows a way back instead of a blank page when a screen crashes. */
export default class ErrorBoundary extends Component {
  state = { failed: false }
  static getDerivedStateFromError() { return { failed: true } }
  componentDidCatch(error, info) { console.error('Screen crashed:', error, info.componentStack) }

  render() {
    if (!this.state.failed) return this.props.children
    return (
      <main className="plain">
        <h1>Something went wrong</h1>
        <p>Recordings already on this phone are safe. Reload to carry on.</p>
        <button onClick={() => location.reload()}>Reload</button>
      </main>
    )
  }
}

import React from 'react'

export default class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props)
    this.state = { hasError: false, error: null, errorInfo: null }
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error }
  }

  componentDidCatch(error, errorInfo) {
    this.setState({ errorInfo })
    console.error('ErrorBoundary caught:', error, errorInfo)
  }

  handleReset = () => {
    this.setState({ hasError: false, error: null, errorInfo: null })
  }

  handleReport = () => {
    console.error('Report this issue:', this.state.error, this.state.errorInfo)
  }

  render() {
    if (this.state.hasError) {
      if (this.props.fallback) return this.props.fallback
      return (
        <div className="rounded-xl border border-danger bg-[#161B22] p-5">
          <h2 className="text-lg font-semibold text-white">Something went wrong 😔</h2>
          <p className="mt-2 break-words font-mono text-sm text-danger">
            {this.state.error?.message || 'Unknown error'}
          </p>
          <div className="mt-4 flex items-center gap-3">
            <button
              type="button"
              onClick={this.handleReset}
              className="rounded-lg bg-navy-border px-4 py-2 text-sm text-white hover:bg-teal hover:text-navy"
            >
              Try refreshing this section
            </button>
            <button
              type="button"
              onClick={this.handleReport}
              className="text-xs text-muted underline hover:text-white"
            >
              Report this issue
            </button>
          </div>
        </div>
      )
    }
    return this.props.children
  }
}

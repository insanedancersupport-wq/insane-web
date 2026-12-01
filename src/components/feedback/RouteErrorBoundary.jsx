import { useRouteError } from 'react-router-dom'

import { ErrorState } from './ErrorState'

export function RouteErrorBoundary() {
  const error = useRouteError()

  if (import.meta.env.DEV) {
    console.error(error)
  }

  return (
    <main className="auth-page">
      <ErrorState
        action={<button type="button" onClick={() => window.location.reload()}>Reload application</button>}
        description="The application encountered an unexpected error. Reload the page to try again."
        title="The application could not continue"
      />
    </main>
  )
}

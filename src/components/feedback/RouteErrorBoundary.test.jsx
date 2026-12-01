import { render, screen } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { RouteErrorBoundary } from './RouteErrorBoundary'

afterEach(() => {
  vi.restoreAllMocks()
})

describe('RouteErrorBoundary', () => {
  it('renders a recovery screen without exposing the exception details', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const router = createMemoryRouter([{
      errorElement: <RouteErrorBoundary />,
      element: <ThrowingRoute />,
      path: '/',
    }], { initialEntries: ['/'] })

    render(<RouterProvider router={router} />)

    expect(screen.getByRole('alert')).toHaveTextContent('The application could not continue')
    expect(screen.getByRole('button', { name: 'Reload application' })).toBeInTheDocument()
    expect(screen.queryByText('route failure')).not.toBeInTheDocument()
  })
})

function ThrowingRoute() {
  throw new Error('route failure')
}

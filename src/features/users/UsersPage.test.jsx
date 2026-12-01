import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { AuthContext } from '../auth/AuthContext'
import { UsersPage } from './UsersPage'
import { listTrainers, listUsers, manageUser } from './usersApi'

vi.mock('./usersApi', () => ({
  listTrainers: vi.fn(),
  listUsers: vi.fn(),
  manageUser: vi.fn(),
}))

afterEach(cleanup)

function renderPage() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })

  return render(
    <QueryClientProvider client={queryClient}>
      <AuthContext.Provider value={{ profile: { id: 'admin-id', role: 'admin' } }}>
        <MemoryRouter initialEntries={['/app/users']}>
          <UsersPage />
        </MemoryRouter>
      </AuthContext.Provider>
    </QueryClientProvider>,
  )
}

function deletionConflict(dependencies = null, status = 409, code = undefined) {
  const error = new Error('This user cannot be deleted because historical business records still reference the account. Deactivate the account instead to preserve that data.')
  error.status = status
  error.code = code
  error.dependencies = dependencies
  return error
}

describe('UsersPage', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    listTrainers.mockResolvedValue([])
    listUsers.mockResolvedValue([{
      active: true,
      full_name: 'Alex Trainer',
      id: 'trainer-profile',
      role: 'trainer',
    }])
  })

  it('shows the deactivation guidance for an active account deletion conflict', async () => {
    manageUser.mockRejectedValueOnce(deletionConflict({
      assignedTasks: 1,
      createdTasks: 0,
      createdCompetitions: 0,
      createdCompetitionResults: 0,
    }, 409, 'USER_DELETION_BLOCKED'))
    renderPage()

    fireEvent.click(await screen.findByRole('button', { name: 'Delete' }))
    fireEvent.click(screen.getByRole('button', { name: 'Permanently delete' }))

    expect(await screen.findByText('1 assigned task')).toBeInTheDocument()
    expect(screen.getByText('Deactivate the account instead.')).toBeInTheDocument()
    expect(screen.getByRole('dialog', { name: 'Cannot permanently delete user' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Permanently delete' })).not.toBeInTheDocument()
  })

  it('renders all non-zero dependency categories with plural labels and guidance', async () => {
    manageUser.mockRejectedValueOnce(deletionConflict({
      assignedTasks: 2,
      createdTasks: 2,
      createdCompetitions: 1,
      createdCompetitionResults: 3,
    }, 409, 'USER_DELETION_BLOCKED'))
    renderPage()

    fireEvent.click(await screen.findByRole('button', { name: 'Delete' }))
    fireEvent.click(screen.getByRole('button', { name: 'Permanently delete' }))

    expect(await screen.findByText('2 assigned tasks')).toBeInTheDocument()
    expect(screen.getByText('2 created tasks')).toBeInTheDocument()
    expect(screen.getByText('1 created competition')).toBeInTheDocument()
    expect(screen.getByText('3 created competition results')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Tasks page' })).toHaveAttribute('href', '/app/tasks')
    expect(screen.getByRole('link', { name: 'Competitions page' })).toHaveAttribute('href', '/app/competitions')
  })

  it('hides zero-count dependency categories and provides a close-only dialog', async () => {
    manageUser.mockRejectedValueOnce(deletionConflict({
      assignedTasks: 0,
      createdTasks: 0,
      createdCompetitions: 1,
      createdCompetitionResults: 0,
    }, 409, 'USER_DELETION_BLOCKED'))
    renderPage()

    fireEvent.click(await screen.findByRole('button', { name: 'Delete' }))
    fireEvent.click(screen.getByRole('button', { name: 'Permanently delete' }))

    expect(await screen.findByText('1 created competition')).toBeInTheDocument()
    expect(screen.queryByText(/assigned task/)).not.toBeInTheDocument()
    expect(screen.queryByText(/created task/)).not.toBeInTheDocument()
    expect(screen.queryByText(/competition results/)).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Close' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Cancel' })).not.toBeInTheDocument()
  })

  it('explains that an inactive account already cannot access the application', async () => {
    listUsers.mockResolvedValueOnce([{
      active: false,
      full_name: 'Inactive Trainer',
      id: 'trainer-profile',
      role: 'trainer',
    }])
    manageUser.mockRejectedValueOnce(deletionConflict({
      assignedTasks: 1,
      createdTasks: 0,
      createdCompetitions: 0,
      createdCompetitionResults: 0,
    }, 409, 'USER_DELETION_BLOCKED'))
    renderPage()

    fireEvent.click(await screen.findByRole('button', { name: 'Delete' }))
    fireEvent.click(screen.getByRole('button', { name: 'Permanently delete' }))

    expect(await screen.findByText('This account is already inactive and cannot access the application.')).toBeInTheDocument()
  })

  it('supports the legacy conflict response without dependency details', async () => {
    manageUser.mockRejectedValueOnce(deletionConflict())
    renderPage()

    fireEvent.click(await screen.findByRole('button', { name: 'Delete' }))
    fireEvent.click(screen.getByRole('button', { name: 'Permanently delete' }))

    expect(await screen.findByRole('dialog', { name: 'Cannot permanently delete user' }))
      .toHaveTextContent('Deactivate the account instead.')
  })

  it('keeps unrelated deletion errors in the existing page-level error handling', async () => {
    manageUser.mockRejectedValueOnce(new Error('Unable to delete this user.'))
    renderPage()

    fireEvent.click(await screen.findByRole('button', { name: 'Delete' }))
    fireEvent.click(screen.getByRole('button', { name: 'Permanently delete' }))

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent('Unable to delete this user.')
    })
    expect(screen.queryByRole('dialog', { name: 'Permanently delete user' })).not.toBeInTheDocument()
  })

  it('keeps unrelated HTTP 409 errors out of the historical dependency dialog', async () => {
    manageUser.mockRejectedValueOnce(deletionConflict(null, 409, 'OTHER_CONFLICT'))
    renderPage()

    fireEvent.click(await screen.findByRole('button', { name: 'Delete' }))
    fireEvent.click(screen.getByRole('button', { name: 'Permanently delete' }))

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent('This user cannot be deleted')
    })
    expect(screen.queryByRole('dialog', { name: 'Cannot permanently delete user' })).not.toBeInTheDocument()
  })

  it('closes the confirmation dialog after eligible deletion succeeds', async () => {
    manageUser.mockResolvedValueOnce()
    renderPage()

    fireEvent.click(await screen.findByRole('button', { name: 'Delete' }))
    fireEvent.click(screen.getByRole('button', { name: 'Permanently delete' }))

    await waitFor(() => {
      expect(manageUser.mock.calls[0][0]).toEqual({ action: 'delete', userId: 'trainer-profile' })
    })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })
})

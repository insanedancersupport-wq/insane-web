import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { EntityDeletionDialog } from './EntityDeletionDialog'

afterEach(cleanup)

function renderDialog(overrides = {}) {
  const props = {
    dependencies: {},
    description: 'This action is permanent.',
    entityLabel: 'room',
    onClose: vi.fn(),
    onConfirm: vi.fn(),
    open: true,
    pending: false,
    ...overrides,
  }

  render(<EntityDeletionDialog {...props} />)
  return props
}

describe('EntityDeletionDialog', () => {
  it('renders the confirmation action and invokes it once', () => {
    const props = renderDialog()

    fireEvent.click(screen.getByRole('button', { name: 'Permanently delete' }))

    expect(props.onConfirm).toHaveBeenCalledTimes(1)
  })

  it('renders only non-zero dependency categories with singular and plural labels', () => {
    renderDialog({
      dependencies: { scheduleEntries: 1, defaultGroups: 2 },
      dependencyItems: [
        { key: 'scheduleEntries', label: 'schedule entry', guidance: 'Keep history.' },
        { key: 'defaultGroups', label: 'default group', guidance: 'Change the room.' },
      ],
      error: {
        code: 'ROOM_DELETION_BLOCKED',
        dependencies: { scheduleEntries: 1, defaultGroups: 2 },
        message: 'References remain.',
      },
    })

    expect(screen.getByText('1 schedule entry')).toBeInTheDocument()
    expect(screen.getByText('2 default groups')).toBeInTheDocument()
  })

  it('prevents duplicate submission while pending', () => {
    const props = renderDialog({ pending: true })
    const button = screen.getByRole('button', { name: 'Deleting...' })

    expect(button).toBeDisabled()
    fireEvent.click(button)
    expect(props.onConfirm).not.toHaveBeenCalled()
  })

  it('shows unexpected API failures as an alert', () => {
    renderDialog({ error: new Error('Network unavailable') })

    expect(screen.getByRole('alert')).toHaveTextContent('Network unavailable')
  })

  it('warns when a linked Trainer application account remains', () => {
    renderDialog({ entityLabel: 'Trainer record', linkedAccount: true })

    expect(screen.getByText(/linked application account will remain/i)).toBeInTheDocument()
  })
})

import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { CompetitionDetailsPage } from './CompetitionDetailsPage'
import * as api from './competitionsApi'
import { AuthContext } from '../auth/AuthContext'

vi.mock('./competitionsApi', () => ({
  addCompetitionGroup: vi.fn(),
  addCompetitionParticipant: vi.fn(),
  addCompetitionTrainer: vi.fn(),
  deleteCompetition: vi.fn(),
  deleteCompetitionResult: vi.fn(),
  enrollCompetitionGroup: vi.fn(),
  getAvailableGroups: vi.fn(),
  getCompetitionById: vi.fn(),
  getCompetitionGroups: vi.fn(),
  getCompetitionParticipants: vi.fn(),
  getCompetitionResultMembers: vi.fn(),
  getCompetitionResults: vi.fn(),
  getCompetitionTrainers: vi.fn(),
  getCurrentTrainerId: vi.fn(),
  getEligibleStudents: vi.fn(),
  getEligibleTrainers: vi.fn(),
  removeCompetitionGroup: vi.fn(),
  removeCompetitionParticipant: vi.fn(),
  removeCompetitionTrainer: vi.fn(),
  saveCompetitionResult: vi.fn(),
  updateCompetition: vi.fn(),
  participantResultsConflictMessage: 'This participant cannot be removed because they have recorded competition results. Please delete the associated results first.',
}))

afterEach(cleanup)

const competition = {
  competition_date: '2026-11-10',
  created_at: '2026-01-01T00:00:00Z',
  created_by: 'admin-profile',
  description: 'Annual event',
  id: 'competition-id',
  location: 'Bucharest',
  name: 'Autumn Open',
  status: 'upcoming',
  updated_at: '2026-01-01T00:00:00Z',
}

function renderPage(profile) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={queryClient}>
      <AuthContext.Provider value={{ profile }}>
        <MemoryRouter initialEntries={['/app/competitions/competition-id']}>
          <Routes>
            <Route path="/app/competitions/:competitionId" element={<CompetitionDetailsPage />} />
          </Routes>
        </MemoryRouter>
      </AuthContext.Provider>
    </QueryClientProvider>,
  )
}

describe('CompetitionDetailsPage', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    api.getCompetitionById.mockResolvedValue(competition)
    api.getCompetitionGroups.mockResolvedValue([{ group_id: 'group-id', name: 'Crew A' }])
    api.getCompetitionParticipants.mockResolvedValue([{
      enrolled_at: '2026-01-01T00:00:00Z',
      first_name: 'Visible',
      last_name: 'Student',
      participant_id: 'participant-id',
      student_id: 'student-id',
    }])
    api.getCompetitionResultMembers.mockResolvedValue([])
    api.getCompetitionResults.mockResolvedValue([])
    api.getCompetitionTrainers.mockResolvedValue([{
      first_name: 'Maya',
      last_name: 'Dance',
      trainer_id: 'trainer-id',
    }])
    api.getCurrentTrainerId.mockResolvedValue(null)
    api.getAvailableGroups.mockResolvedValue([{ id: 'group-2', name: 'Crew B' }])
    api.getEligibleStudents.mockResolvedValue([])
    api.getEligibleTrainers.mockResolvedValue([])
    api.enrollCompetitionGroup.mockResolvedValue(2)
    api.updateCompetition.mockResolvedValue()
  })

  it('keeps an unassigned trainer in read-only mode', async () => {
    renderPage({ id: 'other-profile', role: 'trainer' })

    expect(await screen.findByText('Autumn Open')).toBeInTheDocument()
    expect(screen.getByText('Maya Dance')).toBeInTheDocument()
    expect(screen.getByText('Crew A')).toBeInTheDocument()
    expect(screen.getByText('Visible Student')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Edit competition' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Add group' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Add student' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Enroll students from group' })).not.toBeInTheDocument()
  })

  it('uses the trainer profile relationship to allow a responsible trainer to enroll a group', async () => {
    api.getCurrentTrainerId.mockResolvedValue('trainer-id')
    renderPage({ id: 'responsible-profile', role: 'trainer' })

    expect(await screen.findByText('Visible Student')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Add result' })).toBeInTheDocument()
    fireEvent.click(await screen.findByRole('button', { name: 'Enroll students from group' }))

    await waitFor(() => expect(api.enrollCompetitionGroup).toHaveBeenCalled())
    expect(api.enrollCompetitionGroup.mock.calls[0][0]).toEqual({
      competitionId: 'competition-id',
      groupId: 'group-id',
    })
    expect(await screen.findByRole('status')).toHaveTextContent('2 students enrolled successfully.')
  })

  it('disables group enrollment while the mutation is pending', async () => {
    let resolveEnrollment
    api.getCurrentTrainerId.mockResolvedValue('trainer-id')
    api.enrollCompetitionGroup.mockReturnValue(new Promise((resolve) => {
      resolveEnrollment = resolve
    }))
    renderPage({ id: 'responsible-profile', role: 'trainer' })

    const enrollButton = await screen.findByRole('button', { name: 'Enroll students from group' })
    fireEvent.click(enrollButton)

    await waitFor(() => expect(enrollButton).toBeDisabled())
    resolveEnrollment(2)
    await waitFor(() => expect(enrollButton).not.toBeDisabled())
  })

  it('sends only changed editable competition fields on admin edit', async () => {
    renderPage({ id: 'admin-profile', role: 'admin' })

    expect(await screen.findByText('Maya Dance')).toBeInTheDocument()
    fireEvent.click(await screen.findByRole('button', { name: 'Edit competition' }))
    fireEvent.change(screen.getByLabelText('Location'), { target: { value: 'Cluj-Napoca' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }))

    await waitFor(() => expect(api.updateCompetition).toHaveBeenCalled())
    expect(api.updateCompetition.mock.calls[0][0]).toEqual({
      id: 'competition-id',
      values: { location: 'Cluj-Napoca' },
    })
  })

  it('reports a participant display query failure instead of treating it as missing data', async () => {
    api.getCompetitionParticipants.mockRejectedValue(new Error('display access failed'))
    renderPage({ id: 'other-profile', role: 'trainer' })

    expect(await screen.findByRole('alert')).toHaveTextContent('Unable to load participants.')
    expect(screen.queryByText('No students enrolled yet.')).not.toBeInTheDocument()
  })

  it('prevents removing a participant with recorded results', async () => {
    api.getCompetitionResultMembers.mockResolvedValue([{
      result_id: 'result-id',
      student_id: 'student-id',
    }])
    renderPage({ id: 'admin-profile', role: 'admin' })

    const removeButtons = await screen.findAllByRole('button', { name: 'Remove' })
    fireEvent.click(removeButtons.at(-1))

    expect(await screen.findByText('This participant cannot be removed because they have recorded competition results. Please delete the associated results first.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Remove participant' })).toBeDisabled()
    expect(api.removeCompetitionParticipant).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeEnabled()
  })

  it('allows removing a participant without recorded results', async () => {
    api.removeCompetitionParticipant.mockResolvedValue()
    renderPage({ id: 'admin-profile', role: 'admin' })

    const removeButtons = await screen.findAllByRole('button', { name: 'Remove' })
    fireEvent.click(removeButtons.at(-1))
    fireEvent.click(screen.getByRole('button', { name: 'Remove participant' }))

    await waitFor(() => expect(api.removeCompetitionParticipant.mock.calls[0][0]).toEqual({
      competitionId: 'competition-id',
      participantId: 'participant-id',
    }))
  })

  it('shows the specific backend dependency error inside the removal dialog', async () => {
    api.removeCompetitionParticipant.mockRejectedValue(new Error(
      'This participant cannot be removed because they have recorded competition results. Please delete the associated results first.',
    ))
    renderPage({ id: 'admin-profile', role: 'admin' })

    const removeButtons = await screen.findAllByRole('button', { name: 'Remove' })
    fireEvent.click(removeButtons.at(-1))
    fireEvent.click(screen.getByRole('button', { name: 'Remove participant' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('This participant cannot be removed because they have recorded competition results.')
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeEnabled()
  })

  it('keeps unrelated participant removal errors unchanged', async () => {
    api.removeCompetitionParticipant.mockRejectedValue(new Error('Unable to remove this participant.'))
    renderPage({ id: 'admin-profile', role: 'admin' })

    const removeButtons = await screen.findAllByRole('button', { name: 'Remove' })
    fireEvent.click(removeButtons.at(-1))
    fireEvent.click(screen.getByRole('button', { name: 'Remove participant' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Unable to remove this participant.')
    expect(screen.queryByText('This participant cannot be removed because they have recorded competition results. Please delete the associated results first.')).not.toBeInTheDocument()
  })

  it('allows removal after associated results are deleted and refreshed', async () => {
    const result = {
      category: 'Solo',
      created_at: '2026-01-01T00:00:00Z',
      id: 'result-id',
      result_type: 'individual',
      team_name: null,
    }
    api.getCompetitionResults
      .mockResolvedValueOnce([result])
      .mockResolvedValue([])
    api.getCompetitionResultMembers
      .mockResolvedValueOnce([{ result_id: 'result-id', student_id: 'student-id' }])
      .mockResolvedValue([])
    api.deleteCompetitionResult.mockResolvedValue()
    renderPage({ id: 'admin-profile', role: 'admin' })

    expect(await screen.findByText('Solo')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Delete result' }))
    fireEvent.click(screen.getAllByRole('button', { name: 'Delete result' }).at(-1))
    await waitFor(() => expect(api.deleteCompetitionResult.mock.calls[0][0]).toBe('result-id'))

    const removeButtons = await screen.findAllByRole('button', { name: 'Remove' })
    fireEvent.click(removeButtons.at(-1))
    expect(await screen.findByRole('button', { name: 'Remove participant' })).toBeEnabled()
  })
})

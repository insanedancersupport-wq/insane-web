import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from 'react-router-dom'

import { ErrorState } from '../../components/feedback/ErrorState'
import { LoadingState } from '../../components/feedback/LoadingState'
import { Badge } from '../../components/ui/Badge'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { Dialog } from '../../components/ui/Dialog'
import { Input } from '../../components/ui/Input'
import { AppShell } from '../../components/layout/AppShell'
import { useAuth } from '../auth/AuthContext'
import { listTrainers } from '../trainers/trainersApi'
import { relationshipLabel } from '../../utils/relationshipOptions'
import { listUsers, manageUser } from './usersApi'

const legacyDeletionConflictMessage = 'This user cannot be deleted because historical business records still reference the account. Deactivate the account instead to preserve that data.'

export function UsersPage() {
  const { profile } = useAuth()
  const queryClient = useQueryClient()
  const [email, setEmail] = useState('')
  const [error, setError] = useState('')
  const [fullName, setFullName] = useState('')
  const [role, setRole] = useState('trainer')
  const [trainerId, setTrainerId] = useState('')
  const [trainerLinks, setTrainerLinks] = useState({})
  const [deleteError, setDeleteError] = useState('')
  const [deleteConflict, setDeleteConflict] = useState(null)
  const [deleteUser, setDeleteUser] = useState(null)
  const { data: users, error: usersError, isLoading } = useQuery({
    queryKey: ['users'],
    queryFn: listUsers,
  })
  const trainersQuery = useQuery({ queryKey: ['trainers'], queryFn: listTrainers })
  const availableTrainers = trainersQuery.data?.filter((trainer) => trainer.active && !trainer.profile_id) ?? []
  const mutation = useMutation({
    mutationFn: manageUser,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['users'] })
      queryClient.invalidateQueries({ queryKey: ['trainers'] })
    },
  })

  async function runAction(payload, onError = null) {
    setError('')

    try {
      await mutation.mutateAsync(payload)
      return true
    } catch (actionError) {
      if (onError) {
        onError(actionError)
      } else {
        setError(actionError.message)
      }
      return false
    }
  }

  async function handleInvite(event) {
    event.preventDefault()
    const succeeded = await runAction({ action: 'invite', email, fullName, role, ...(role === 'trainer' ? { trainerId } : {}) })
    if (!succeeded) {
      return
    }

    setEmail('')
    setFullName('')
    setRole('trainer')
    setTrainerId('')
  }

  function handleDelete(user) {
    setDeleteError('')
    setDeleteConflict(null)
    setDeleteUser(user)
  }

  function closeDeleteDialog() {
    if (!mutation.isPending) {
      setDeleteError('')
      setDeleteConflict(null)
      setDeleteUser(null)
    }
  }

  async function confirmDelete() {
    if (!deleteUser) {
      return
    }

    const user = deleteUser
    const succeeded = await runAction(
      { action: 'delete', userId: user.id },
      (actionError) => {
        const isStructuredConflict = actionError.status === 409 && actionError.code === 'USER_DELETION_BLOCKED'
        const isLegacyConflict = actionError.status === 409
          && !actionError.code
          && actionError.message === legacyDeletionConflictMessage

        if (isStructuredConflict || isLegacyConflict) {
          setDeleteConflict({
            active: user.active,
            dependencies: isStructuredConflict ? actionError.dependencies : null,
          })
          return
        }

        setError(actionError.message)
        setDeleteError('')
        setDeleteConflict(null)
        setDeleteUser(null)
      },
    )

    if (succeeded) {
      closeDeleteDialog()
    }
  }

  function dependencyDetails() {
    if (!deleteConflict?.dependencies) {
      return []
    }

    return [
      {
        count: deleteConflict.dependencies.assignedTasks,
        guidance: <>Reassign these tasks from the <Link to="/app/tasks" onClick={closeDeleteDialog}>Tasks page</Link>, or delete them only if they are no longer needed.</>,
        label: 'assigned task',
      },
      {
        count: deleteConflict.dependencies.createdTasks,
        guidance: 'The account is referenced as the original task author.',
        label: 'created task',
      },
      {
        count: deleteConflict.dependencies.createdCompetitions,
        guidance: <>The account is referenced as the competition creator. Review it from the <Link to="/app/competitions" onClick={closeDeleteDialog}>Competitions page</Link>.</>,
        label: 'created competition',
      },
      {
        count: deleteConflict.dependencies.createdCompetitionResults,
        guidance: 'The account is referenced as the result creator.',
        label: 'created competition result',
      },
    ].filter(({ count }) => count > 0)
  }

  return (
    <AppShell title="Users">
      <section className="page-intro" aria-labelledby="users-title">
        <p className="eyebrow">Administration</p>
        <h2 id="users-title">Application users</h2>
        <p>Invite accounts and manage their roles or access status.</p>
      </section>

      <Card className="users-card">
        <h3>Invite user</h3>
        <form className="users-invite-form" onSubmit={handleInvite}>
          <Input
            autoComplete="name"
            label="Full name"
            onChange={(event) => setFullName(event.target.value)}
            required
            value={fullName}
          />
          <Input
            autoComplete="email"
            label="Email address"
            onChange={(event) => setEmail(event.target.value)}
            required
            type="email"
            value={email}
          />
          <label className="field" htmlFor="user-role">
            <span className="field__label">Role</span>
            <select
              className="field__input"
              id="user-role"
              onChange={(event) => setRole(event.target.value)}
              value={role}
            >
              <option value="trainer">Trainer</option>
              <option value="admin">Administrator</option>
            </select>
          </label>
          {role === 'trainer' && (
            <label className="field" htmlFor="invited-trainer">
              <span className="field__label">Trainer record</span>
              <select className="field__input" id="invited-trainer" onChange={(event) => setTrainerId(event.target.value)} required value={trainerId}>
                <option value="">Select an active Trainer record</option>
                {availableTrainers.map((trainer) => (
                  <option key={trainer.id} value={trainer.id}>{trainer.first_name} {trainer.last_name}</option>
                ))}
              </select>
            </label>
          )}
          <Button disabled={mutation.isPending} type="submit">
            {mutation.isPending ? 'Sending invitation...' : 'Send invitation'}
          </Button>
        </form>
      </Card>

      {error && <p className="users-error" role="alert">{error}</p>}
      {isLoading && <LoadingState label="Loading users" />}
      {usersError && <ErrorState description="Users could not be loaded." title="Unable to load users" />}
      {users && (
        <section aria-label="Application users" className="users-list">
          {users.map((user) => {
            const isCurrentUser = user.id === profile.id
            const linkedTrainer = trainersQuery.data?.find((trainer) => trainer.profile_id === user.id)

            return (
              <Card className="user-row" key={user.id}>
                <div>
                  <h3>{user.full_name}</h3>
                  <div className="user-row__badges">
                    <Badge tone={user.role === 'admin' ? 'warning' : 'default'}>{user.role}</Badge>
                    <Badge tone={user.active ? 'success' : 'danger'}>
                      {user.active ? 'Active' : 'Inactive'}
                    </Badge>
                  </div>
                </div>
                {user.role === 'trainer' && (
                  <p>
                    Linked Trainer: {linkedTrainer
                      ? relationshipLabel(`${linkedTrainer.first_name} ${linkedTrainer.last_name}`, linkedTrainer.active)
                      : 'No Trainer record linked'}
                  </p>
                )}
                <div className="user-row__actions">
                  <Button
                    disabled={isCurrentUser || mutation.isPending}
                    onClick={() => void runAction({
                      action: 'update',
                      role: user.role === 'admin' ? 'trainer' : 'admin',
                      userId: user.id,
                    })}
                    variant="tertiary"
                  >
                    Make {user.role === 'admin' ? 'trainer' : 'admin'}
                  </Button>
                  <Button
                    disabled={isCurrentUser || mutation.isPending}
                    onClick={() => void runAction({
                      action: 'set-active',
                      active: !user.active,
                      userId: user.id,
                    })}
                    variant="secondary"
                  >
                    {user.active ? 'Deactivate' : 'Activate'}
                  </Button>
                  {user.role === 'trainer' && (
                    <>
                      <select
                        aria-label={`Trainer record for ${user.full_name}`}
                        className="field__input"
                        disabled={mutation.isPending || availableTrainers.length === 0}
                        onChange={(event) => setTrainerLinks((current) => ({ ...current, [user.id]: event.target.value }))}
                        value={trainerLinks[user.id] ?? ''}
                      >
                        <option value="">Select Trainer record</option>
                        {availableTrainers.map((trainer) => (
                          <option key={trainer.id} value={trainer.id}>{trainer.first_name} {trainer.last_name}</option>
                        ))}
                      </select>
                      <Button
                        disabled={mutation.isPending || !trainerLinks[user.id]}
                        onClick={() => void runAction({ action: 'link-trainer', trainerId: trainerLinks[user.id], userId: user.id })}
                        variant="secondary"
                      >
                        Link trainer
                      </Button>
                    </>
                  )}
                  <Button
                    disabled={isCurrentUser || mutation.isPending}
                    onClick={() => handleDelete(user)}
                    variant="tertiary"
                  >
                    Delete
                  </Button>
                </div>
              </Card>
            )
          })}
        </section>
      )}
      <Dialog
        footer={(
          <div className="form-actions">
            {deleteConflict ? (
              <Button onClick={closeDeleteDialog} variant="tertiary">Close</Button>
            ) : (
              <>
                <Button disabled={mutation.isPending} onClick={() => void confirmDelete()}>
                  {mutation.isPending ? 'Deleting...' : 'Permanently delete'}
                </Button>
                <Button disabled={mutation.isPending} onClick={closeDeleteDialog} variant="tertiary">Cancel</Button>
              </>
            )}
          </div>
        )}
        onClose={closeDeleteDialog}
        open={deleteUser !== null}
        title={deleteConflict ? 'Cannot permanently delete user' : 'Permanently delete user'}
      >
        {deleteConflict ? (
          <>
            {deleteConflict.dependencies ? (
              <>
                <p>This account cannot be permanently deleted because it has the following dependencies:</p>
                <ul>
                  {dependencyDetails().map(({ count, guidance, label }) => (
                    <li key={label}>
                      <strong>{count} {count === 1 ? label : `${label}s`}</strong> — {guidance}
                    </li>
                  ))}
                </ul>
              </>
            ) : (
              <p>{legacyDeletionConflictMessage}</p>
            )}
            <p>
              {deleteConflict.active
                ? 'Deactivate the account instead.'
                : 'This account is already inactive and cannot access the application.'}
            </p>
          </>
        ) : (
          <>
            <p>Delete {deleteUser?.full_name}&apos;s account permanently?</p>
            {deleteError && <p className="users-error" role="alert">{deleteError}</p>}
          </>
        )}
      </Dialog>
    </AppShell>
  )
}

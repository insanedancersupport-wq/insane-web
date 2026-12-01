import { Button } from '../ui/Button'
import { Dialog } from '../ui/Dialog'
import { Input } from '../ui/Input'

function pluralize(label, count) {
  return `${count} ${label}${count === 1 ? '' : 's'}`
}

export function EntityDeletionDialog({
  confirmation = '',
  confirmationLabel = 'Type DELETE to confirm',
  dependencies,
  description,
  entityLabel,
  error,
  linkedAccount = false,
  onChangeConfirmation,
  onClose,
  onConfirm,
  open,
  pending,
  requireConfirmation = false,
  dependencyItems = [],
}) {
  const isConflict = Boolean(error?.code?.endsWith('_DELETION_BLOCKED'))
  const visibleDependencies = dependencyItems
    .map((item) => ({ ...item, count: dependencies?.[item.key] ?? 0 }))
    .filter((item) => item.count > 0)

  return (
    <Dialog
      onClose={() => !pending && onClose()}
      open={open}
      title={isConflict ? `Cannot permanently delete ${entityLabel}` : `Permanently delete ${entityLabel}`}
    >
      <div className="entity-form">
        {isConflict ? (
          <>
            <p>{error.message}</p>
            <ul>
              {visibleDependencies.map((item) => (
                <li key={item.key}>
                  <strong>{pluralize(item.label, item.count)}</strong>: {item.guidance}
                </li>
              ))}
            </ul>
            <Button onClick={onClose} variant="tertiary">Close</Button>
          </>
        ) : (
          <>
            <p className="form-error">{description}</p>
            {linkedAccount && <p className="form-error">The linked application account will remain and will not be deleted or deactivated.</p>}
            {error && <p className="form-error" role="alert">{error.message}</p>}
            {requireConfirmation && (
              <Input
                label={confirmationLabel}
                onChange={(event) => onChangeConfirmation(event.target.value)}
                value={confirmation}
              />
            )}
            <div className="form-actions">
              <Button
                disabled={pending || (requireConfirmation && confirmation !== 'DELETE')}
                onClick={onConfirm}
              >
                {pending ? 'Deleting...' : 'Permanently delete'}
              </Button>
              <Button disabled={pending} onClick={onClose} variant="tertiary">Cancel</Button>
            </div>
          </>
        )}
      </div>
    </Dialog>
  )
}

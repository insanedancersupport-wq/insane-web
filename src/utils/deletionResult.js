const entityLabels = {
  group: 'group',
  room: 'room',
  scheduleEntry: 'schedule entry',
  student: 'student',
  trainer: 'Trainer record',
}

const conflictMessages = {
  GROUP_DELETION_BLOCKED: 'This group cannot be permanently deleted because records still reference it.',
  ROOM_DELETION_BLOCKED: 'This room cannot be permanently deleted because records still reference it.',
  SCHEDULE_ENTRY_DELETION_BLOCKED: 'This schedule entry cannot be permanently deleted because attendance records exist. Cancel it instead to preserve history.',
  STUDENT_DELETION_BLOCKED: 'This student cannot be permanently deleted because records still reference the student.',
  TRAINER_DELETION_BLOCKED: 'This Trainer record cannot be permanently deleted because records still reference it.',
}

export function resolveDeletionResult(data, entity) {
  if (data?.code === 'DELETED') {
    return data
  }

  const code = data?.code ?? 'UNKNOWN'
  const error = new Error(
    conflictMessages[code]
      ?? (code === 'ENTITY_ACTIVE'
        ? `Only inactive ${entityLabels[entity] ?? entity} records can be permanently deleted.`
        : code === 'NOT_FOUND'
          ? `The ${entityLabels[entity] ?? entity} was not found.`
          : code === 'UNAUTHORIZED'
            ? 'Administrator access is required.'
            : `Unable to permanently delete the ${entityLabels[entity] ?? entity}.`),
  )
  error.code = code
  error.dependencies = data?.dependencies ?? null
  error.linkedAccount = data?.linkedAccount ?? false
  throw error
}


export const profileDeletionBlockedCode = 'USER_DELETION_BLOCKED'
export const profileDeletionBlockedMessage = 'This user cannot be deleted because historical business records still reference the account. Deactivate the account instead to preserve that data.'

const referenceChecks = [
  { column: 'assigned_to', name: 'assignedTasks', table: 'tasks' },
  { column: 'created_by', name: 'createdTasks', table: 'tasks' },
  { column: 'created_by', name: 'createdCompetitions', table: 'competitions' },
  { column: 'created_by', name: 'createdCompetitionResults', table: 'competition_results' },
]

function emptyDependencies() {
  return {
    assignedTasks: 0,
    createdTasks: 0,
    createdCompetitions: 0,
    createdCompetitionResults: 0,
  }
}

export async function findProfileDeletionBlocker(client, userId) {
  const dependencies = emptyDependencies()

  for (const reference of referenceChecks) {
    const { count, error } = await client
      .from(reference.table)
      .select('id', { count: 'exact', head: true })
      .eq(reference.column, userId)

    if (error) {
      return { blocker: null, dependencies: null, error, failedCheck: reference.name }
    }

    dependencies[reference.name] = count ?? 0
  }

  const hasDependencies = Object.values(dependencies).some((count) => count > 0)

  return {
    blocker: hasDependencies ? 'profile-references' : null,
    dependencies,
    error: null,
    failedCheck: null,
  }
}

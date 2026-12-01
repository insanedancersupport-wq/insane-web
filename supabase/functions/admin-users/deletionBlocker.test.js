import { describe, expect, it } from 'vitest'

import {
  findProfileDeletionBlocker,
  profileDeletionBlockedCode,
  profileDeletionBlockedMessage,
} from './deletionBlocker'

function createClient(results) {
  const calls = []

  return {
    calls,
    from(table) {
      return {
        select(columns, options) {
          return {
            eq(column, userId) {
                calls.push({ column, columns, options, table, userId })
              return Promise.resolve(results[`${table}.${column}`] ?? { count: 0, error: null })
            },
          }
        },
      }
    },
  }
}

const userId = 'user-1'

describe('findProfileDeletionBlocker', () => {
  it('returns every dependency category and exact counts', async () => {
    const client = createClient({
      'tasks.assigned_to': { count: 1, error: null },
      'tasks.created_by': { count: 2, error: null },
      'competitions.created_by': { count: 3, error: null },
      'competition_results.created_by': { count: 4, error: null },
    })

    await expect(findProfileDeletionBlocker(client, userId)).resolves.toEqual({
      blocker: 'profile-references',
      dependencies: {
        assignedTasks: 1,
        createdTasks: 2,
        createdCompetitions: 3,
        createdCompetitionResults: 4,
      },
      error: null,
      failedCheck: null,
    })
    expect(client.calls).toHaveLength(4)
    expect(client.calls.every(({ options }) => options.count === 'exact' && options.head)).toBe(true)
  })

  it('supports zero dependencies for eligible deletion', async () => {
    const client = createClient({})

    await expect(findProfileDeletionBlocker(client, userId)).resolves.toEqual({
      blocker: null,
      dependencies: {
        assignedTasks: 0,
        createdTasks: 0,
        createdCompetitions: 0,
        createdCompetitionResults: 0,
      },
      error: null,
      failedCheck: null,
    })
  })

  it('fails closed and identifies the failed category', async () => {
    const client = createClient({
      'tasks.assigned_to': { count: null, error: { code: '42501' } },
    })

    await expect(findProfileDeletionBlocker(client, userId)).resolves.toEqual({
      blocker: null,
      dependencies: null,
      error: { code: '42501' },
      failedCheck: 'assignedTasks',
    })
    expect(client.calls).toHaveLength(1)
  })

  it('exports the stable conflict response contract', () => {
    expect(profileDeletionBlockedCode).toBe('USER_DELETION_BLOCKED')
    expect(profileDeletionBlockedMessage).toContain('historical business records')
  })
})

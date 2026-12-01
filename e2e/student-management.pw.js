import { createHmac } from 'node:crypto'

import { expect, test } from './fixtures.js'

function localToken(user) {
  if (!process.env.E2E_JWT_SECRET) {
    throw new Error('E2E_JWT_SECRET is required for local authenticated browser workflows.')
  }

  const now = Math.floor(Date.now() / 1000)
  const encode = (value) => Buffer.from(JSON.stringify(value)).toString('base64url')
  const header = encode({ alg: 'HS256', typ: 'JWT' })
  const payload = encode({
    aud: 'authenticated',
    email: user.email,
    exp: now + 3600,
    iat: now,
    iss: 'supabase-demo',
    role: 'authenticated',
    sub: user.id,
  })
  const signature = createHmac('sha256', process.env.E2E_JWT_SECRET)
    .update(`${header}.${payload}`)
    .digest('base64url')

  return `${header}.${payload}.${signature}`
}

async function openAs(page, user) {
  const accessToken = localToken(user)
  await page.addInitScript(({ accessToken, user }) => {
    const session = {
      access_token: accessToken,
      expires_at: Math.floor(Date.now() / 1000) + 3600,
      expires_in: 3600,
      refresh_token: '',
      token_type: 'bearer',
      user: {
        aud: 'authenticated',
        email: user.email,
        id: user.id,
        role: 'authenticated',
      },
    }
    const value = JSON.stringify(session)
    localStorage.setItem('sb-127-auth-token', value)
    localStorage.setItem('sb-localhost-auth-token', value)
  }, { accessToken, user })
  await page.goto('/app/students')
  await expect(page.locator('h1', { hasText: 'Students' })).toBeVisible()
}

async function createStudent(page, { firstName, groupName }) {
  await page.getByRole('button', { name: 'Add student' }).click()
  const dialog = page.getByRole('dialog', { name: 'Add student' })
  await dialog.getByLabel('First name').fill(firstName)
  await dialog.getByLabel('Last name').fill('Integration')
  if (groupName) {
    await dialog.getByLabel(groupName).check()
  }
  await dialog.getByRole('button', { name: 'Save student' }).click()
  await expect(dialog).toBeHidden()
}

async function editStudent(page, heading, callback) {
  const card = page.getByRole('heading', { name: heading }).locator('..').locator('..')
  await card.getByRole('button', { name: 'Edit' }).click()
  const dialog = page.getByRole('dialog', { name: 'Edit student' })
  await callback(dialog)
  await dialog.getByRole('button', { name: 'Save student' }).click()
  await expect(dialog).toBeHidden()
  return card
}

async function deleteStudent(page, heading) {
  const card = page.getByRole('heading', { name: heading }).locator('..').locator('..')
  await card.getByRole('button', { name: 'Delete permanently' }).click()
  const dialog = page.getByRole('dialog', { name: 'Permanently delete student' })
  await dialog.getByLabel('Type DELETE to confirm').fill('DELETE')
  await dialog.getByRole('button', { name: 'Permanently delete' }).click()
  await expect(dialog).toBeHidden()
  await expect(page.getByRole('heading', { name: heading })).toHaveCount(0)
}

test.describe('student management workflows', () => {
  test('covers group assignment, safe deletion, attendance protection, and trainer restrictions', async ({ page, workspace }) => {
    const alternateGroup = (await workspace.adminClient.from('groups').insert({
      category: 'E2E',
      level: 'Intermediate',
      name: `E2E Created Group ${workspace.runId} Alternate`,
    }).select('id, name').single()).data
    const inactiveGroup = (await workspace.adminClient.from('groups').insert({
      active: false,
      category: 'E2E',
      level: 'Intermediate',
      name: `E2E Created Group ${workspace.runId} Inactive`,
    }).select('id, name').single()).data

    await openAs(page, workspace.admin)

    const noGroupFirstName = `E2E Created Student ${workspace.runId} No Group`
    const noGroupHeading = `${noGroupFirstName} Integration`
    await createStudent(page, { firstName: noGroupFirstName })
    await editStudent(page, noGroupHeading, async (dialog) => {
      await dialog.getByLabel('Status').selectOption('inactive')
      await expect(dialog.getByText('No active groups are available for new assignments.')).not.toBeVisible()
    })
    const noGroupStudent = (await workspace.adminClient.from('students').select('id').eq('first_name', noGroupFirstName).single()).data
    await deleteStudent(page, noGroupHeading)
    expect((await workspace.adminClient.from('students').select('id').eq('id', noGroupStudent.id).maybeSingle()).data).toBeNull()

    const assignmentFirstName = `E2E Created Student ${workspace.runId} Assignment`
    const assignmentHeading = `${assignmentFirstName} Integration`
    await createStudent(page, { firstName: assignmentFirstName })
    await editStudent(page, assignmentHeading, async (dialog) => {
      await dialog.getByLabel(workspace.group.name).check()
    })
    const assignmentStudent = (await workspace.adminClient.from('students').select('id').eq('first_name', assignmentFirstName).single()).data
    expect((await workspace.adminClient.from('student_groups').select('group_id').eq('student_id', assignmentStudent.id)).data)
      .toEqual([{ group_id: workspace.group.id }])

    const moveFirstName = `E2E Created Student ${workspace.runId} Move`
    const moveHeading = `${moveFirstName} Integration`
    await createStudent(page, { firstName: moveFirstName, groupName: workspace.group.name })
    await editStudent(page, moveHeading, async (dialog) => {
      await dialog.getByLabel(workspace.group.name).uncheck()
      await dialog.getByLabel(alternateGroup.name).check()
    })
    let moveStudent = (await workspace.adminClient.from('students').select('id').eq('first_name', moveFirstName).single()).data
    let memberships = (await workspace.adminClient.from('student_groups').select('group_id').eq('student_id', moveStudent.id)).data
    expect(memberships.map(({ group_id }) => group_id)).toEqual([alternateGroup.id])
    await editStudent(page, moveHeading, async (dialog) => {
      await dialog.getByLabel(alternateGroup.name).click()
      await dialog.getByLabel('Status').selectOption('inactive')
    })
    await deleteStudent(page, moveHeading)
    expect((await workspace.adminClient.from('students').select('id').eq('id', moveStudent.id).maybeSingle()).data).toBeNull()

    const inactiveFirstName = `E2E Created Student ${workspace.runId} Inactive Move`
    const inactiveHeading = `${inactiveFirstName} Integration`
    const inactiveStudent = (await workspace.adminClient.from('students').insert({
      first_name: inactiveFirstName,
      last_name: 'Integration',
      status: 'active',
    }).select('id').single()).data
    await workspace.adminClient.from('student_groups').insert({
      group_id: inactiveGroup.id,
      joined_on: '2026-01-01',
      student_id: inactiveStudent.id,
    })
    await page.reload()
    await editStudent(page, inactiveHeading, async (dialog) => {
      await expect(dialog.getByLabel(`${inactiveGroup.name} (Inactive)`)).toBeChecked()
      await dialog.getByLabel(`${inactiveGroup.name} (Inactive)`).click()
      await dialog.getByLabel(workspace.group.name).check()
    })
    memberships = (await workspace.adminClient.from('student_groups').select('group_id').eq('student_id', inactiveStudent.id)).data
    expect(memberships.map(({ group_id }) => group_id)).toEqual([workspace.group.id])

    const attendanceStudent = workspace.student
    await workspace.adminClient.from('attendance_records').insert({
      marked_by: workspace.admin.id,
      schedule_entry_id: workspace.scheduleEntry.id,
      status: 'present',
      student_id: attendanceStudent.id,
    })
    await workspace.adminClient.from('student_groups').delete().eq('student_id', attendanceStudent.id)
    await page.reload()
    await editStudent(page, `E2E Student ${workspace.runId}`, async (dialog) => {
      await dialog.getByLabel('Status').selectOption('inactive')
    })
    const attendanceCard = page.getByRole('heading', { name: `E2E Student ${workspace.runId}` }).locator('..').locator('..')
    await attendanceCard.getByRole('button', { name: 'Delete permanently' }).click()
    const blockedDialog = page.getByRole('dialog', { name: 'Permanently delete student' })
    await blockedDialog.getByLabel('Type DELETE to confirm').fill('DELETE')
    await blockedDialog.getByRole('button', { name: 'Permanently delete' }).click()
    await expect(page.getByRole('dialog', { name: 'Cannot permanently delete student' })).toBeVisible()
    expect((await workspace.adminClient.from('attendance_records').select('id').eq('student_id', attendanceStudent.id)).data).toHaveLength(1)
    await page.getByRole('button', { name: 'Close', exact: true }).click()
    await workspace.adminClient.from('student_groups').insert({
      group_id: workspace.group.id,
      joined_on: '2026-01-01',
      student_id: attendanceStudent.id,
    })

    const trainerPage = await page.context().newPage()
    await openAs(trainerPage, workspace.trainer)
    await expect(trainerPage.getByRole('button', { name: 'Delete permanently' })).toHaveCount(0)
    await trainerPage.close()

    expect((await workspace.adminClient.from('student_groups').select('group_id').eq('student_id', assignmentStudent.id)).data)
      .toEqual([{ group_id: workspace.group.id }])
  })
})

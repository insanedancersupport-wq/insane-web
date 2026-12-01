import { createClient } from 'npm:@supabase/supabase-js@2'

import {
  findProfileDeletionBlocker,
  profileDeletionBlockedCode,
  profileDeletionBlockedMessage,
} from './deletionBlocker.js'
import { invitationRedirectUrl } from './invitationRedirect.js'

const corsHeaders = {
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Origin': '*',
}

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

function respond(status: number, body: Record<string, unknown>) {
  return new Response(JSON.stringify(body), {
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    status,
  })
}

function parseRole(role: unknown) {
  return role === 'admin' || role === 'trainer' ? role : null
}

function parseUserId(userId: unknown) {
  return typeof userId === 'string' && uuidPattern.test(userId) ? userId : null
}

function parseTrainerId(trainerId: unknown) {
  return typeof trainerId === 'string' && uuidPattern.test(trainerId) ? trainerId : null
}

function parseFullName(fullName: unknown) {
  if (typeof fullName !== 'string') {
    return null
  }

  const normalized = fullName.trim()
  return normalized.length > 0 && normalized.length <= 200 ? normalized : null
}

function secretKey() {
  const configuredKeys = Deno.env.get('SUPABASE_SECRET_KEYS')

  if (configuredKeys) {
    try {
      const keys = JSON.parse(configuredKeys)
      if (typeof keys.default === 'string' && keys.default) {
        return keys.default
      }
    } catch {
      return null
    }
  }

  return Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || null
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  if (request.method !== 'POST') {
    return respond(405, { error: 'Method not allowed.' })
  }

  const serverSecretKey = secretKey()
  const supabaseUrl = Deno.env.get('SUPABASE_URL')
  const authorization = request.headers.get('Authorization')

  if (!serverSecretKey || !supabaseUrl) {
    return respond(500, { error: 'User administration is unavailable.' })
  }

  if (!authorization?.startsWith('Bearer ')) {
    return respond(401, { error: 'Authentication is required.' })
  }

  const adminClient = createClient(supabaseUrl, serverSecretKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  })
  const accessToken = authorization.slice('Bearer '.length)
  const { data: userData, error: userError } = await adminClient.auth.getUser(accessToken)

  if (userError || !userData.user) {
    return respond(401, { error: 'Authentication is required.' })
  }

  const { data: callerProfile, error: profileError } = await adminClient
    .from('profiles')
    .select('active, role, onboarding_completed_at')
    .eq('id', userData.user.id)
    .maybeSingle()

  if (
    profileError
    || !callerProfile
    || !callerProfile.active
    || !callerProfile.onboarding_completed_at
    || callerProfile.role !== 'admin'
  ) {
    return respond(403, { error: 'Administrator access is required.' })
  }

  let payload: Record<string, unknown>
  try {
    payload = await request.json()
  } catch {
    return respond(400, { error: 'Request body must be valid JSON.' })
  }

  if (!payload || Array.isArray(payload)) {
    return respond(400, { error: 'Request body must be an object.' })
  }

  const action = payload.action

  if (action === 'invite') {
    const email = typeof payload.email === 'string' ? payload.email.trim().toLowerCase() : ''
    const fullName = parseFullName(payload.fullName)
    const role = parseRole(payload.role)

    const trainerId = role === 'trainer' ? parseTrainerId(payload.trainerId) : null

    if (!emailPattern.test(email) || !fullName || !role || (role === 'trainer' && !trainerId)) {
      return respond(400, { error: 'A valid email address, name, and role are required.' })
    }

    if (trainerId) {
      const { data: trainer, error: trainerError } = await adminClient
        .from('trainers')
        .select('id')
        .eq('id', trainerId)
        .eq('active', true)
        .is('profile_id', null)
        .maybeSingle()

      if (trainerError || !trainer) {
        return respond(400, { error: 'Select an active Trainer record that is not linked to another account.' })
      }
    }

    let redirectTo: string
    try {
      redirectTo = invitationRedirectUrl(Deno.env.get('APP_URL'))
    } catch {
      return respond(500, { error: 'User invitations are unavailable.' })
    }

    const { data, error } = await adminClient.auth.admin.inviteUserByEmail(email, {
      data: { full_name: fullName },
      redirectTo,
    })

    if (error || !data.user) {
      return respond(400, { error: 'Unable to invite this user.' })
    }

    if (role === 'admin') {
      const { error: roleError } = await adminClient
        .from('profiles')
        .update({ role })
        .eq('id', data.user.id)

      if (roleError) {
        return respond(500, { error: 'The invitation was created, but the role could not be assigned.' })
      }
    }

    if (trainerId) {
      const { data: linkedTrainer, error: linkError } = await adminClient
        .from('trainers')
        .update({ profile_id: data.user.id })
        .eq('id', trainerId)
        .eq('active', true)
        .is('profile_id', null)
        .select('id')
        .maybeSingle()

      if (linkError || !linkedTrainer) {
        return respond(500, { error: 'The invitation was created, but the selected Trainer record could not be linked. Link it from Users after the record is available.' })
      }
    }

    return respond(201, { success: true })
  }

  const targetUserId = parseUserId(payload.userId)
  if (!targetUserId) {
    return respond(400, { error: 'A valid user identifier is required.' })
  }

  if (targetUserId === userData.user.id) {
    return respond(400, { error: 'Administrators cannot modify their own access through this tool.' })
  }

  const { data: targetProfile, error: targetProfileError } = await adminClient
    .from('profiles')
    .select('id, role')
    .eq('id', targetUserId)
    .maybeSingle()

  if (targetProfileError) {
    return respond(500, { error: 'Unable to verify the target user.' })
  }

  if (!targetProfile) {
    return respond(404, { error: 'The target user was not found.' })
  }

  if (action === 'link-trainer') {
    const trainerId = parseTrainerId(payload.trainerId)
    if (!trainerId || targetProfile.role !== 'trainer') {
      return respond(400, { error: 'A valid Trainer record is required.' })
    }

    const { data: existingTrainer, error: existingTrainerError } = await adminClient
      .from('trainers')
      .select('id')
      .eq('profile_id', targetUserId)
      .maybeSingle()

    if (existingTrainerError) {
      return respond(500, { error: 'Unable to verify the target Trainer association.' })
    }

    if (existingTrainer) {
      return respond(409, { error: 'This user is already linked to another Trainer record.' })
    }

    const { data: trainer, error: linkError } = await adminClient
      .from('trainers')
      .update({ profile_id: targetUserId })
      .eq('id', trainerId)
      .eq('active', true)
      .is('profile_id', null)
      .select('id')
      .maybeSingle()

    if (linkError || !trainer) {
      return respond(400, { error: 'Select an active Trainer record that is not linked to another account.' })
    }

    return respond(200, { success: true })
  }

  if (action === 'update') {
    const fullName = payload.fullName === undefined ? undefined : parseFullName(payload.fullName)
    const role = payload.role === undefined ? undefined : parseRole(payload.role)

    if ((payload.fullName !== undefined && !fullName) || (payload.role !== undefined && !role)) {
      return respond(400, { error: 'Provide a valid name or role update.' })
    }

    if (!fullName && !role) {
      return respond(400, { error: 'Provide at least one user change.' })
    }

    if (fullName) {
      const { data: updatedProfile, error } = await adminClient
        .from('profiles')
        .update({ full_name: fullName })
        .eq('id', targetUserId)
        .select('id')
        .maybeSingle()

      if (error || !updatedProfile) {
        return respond(404, { error: 'The target user was not found.' })
      }

      const { error: metadataError } = await adminClient.auth.admin.updateUserById(targetUserId, {
        user_metadata: { full_name: fullName },
      })

      if (metadataError) {
        return respond(500, { error: 'The profile was updated, but account metadata could not be synchronized.' })
      }
    }

    if (role) {
      const { data: updatedProfile, error } = await adminClient
        .from('profiles')
        .update({ role })
        .eq('id', targetUserId)
        .select('id')
        .maybeSingle()

      if (error || !updatedProfile) {
        return respond(404, { error: 'The target user was not found.' })
      }
    }

    return respond(200, { success: true })
  }

  if (action === 'set-active') {
    if (typeof payload.active !== 'boolean') {
      return respond(400, { error: 'An active status is required.' })
    }

    const { data: updatedProfile, error: profileUpdateError } = await adminClient
      .from('profiles')
      .update({ active: payload.active })
      .eq('id', targetUserId)
      .select('id')
      .maybeSingle()

    if (profileUpdateError || !updatedProfile) {
      return respond(404, { error: 'The target user was not found.' })
    }

    const { error: authUpdateError } = await adminClient.auth.admin.updateUserById(targetUserId, {
      ban_duration: payload.active ? 'none' : '876000h',
    })

    if (authUpdateError) {
      return respond(500, { error: 'The profile was updated, but the account status could not be synchronized.' })
    }

    return respond(200, { success: true })
  }

  if (action === 'delete') {
    const deletionCheck = await findProfileDeletionBlocker(adminClient, targetUserId)

    if (deletionCheck.error) {
      console.error('Unable to verify profile deletion references.', {
        check: deletionCheck.failedCheck,
        code: deletionCheck.error.code ?? 'unknown',
      })
      return respond(500, { error: 'Unable to verify whether this user can be deleted.' })
    }

    if (deletionCheck.blocker) {
      return respond(409, {
        code: profileDeletionBlockedCode,
        dependencies: deletionCheck.dependencies,
        error: profileDeletionBlockedMessage,
      })
    }

    const { error } = await adminClient.auth.admin.deleteUser(targetUserId)

    if (error) {
      console.error('Unable to delete user account.', {
        error: error.message,
        status: error.status ?? null,
      })

      const failedDeletionCheck = await findProfileDeletionBlocker(adminClient, targetUserId)
      if (failedDeletionCheck.blocker) {
        return respond(409, {
          code: profileDeletionBlockedCode,
          dependencies: failedDeletionCheck.dependencies,
          error: profileDeletionBlockedMessage,
        })
      }

      if (failedDeletionCheck.error) {
        console.error('Unable to verify profile deletion references after deletion failure.', {
          check: failedDeletionCheck.failedCheck,
          code: failedDeletionCheck.error.code ?? 'unknown',
        })
      }

      return respond(400, { error: 'Unable to delete this user.' })
    }

    return respond(200, { success: true })
  }

  return respond(400, { error: 'Unsupported user administration action.' })
})

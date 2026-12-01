create or replace function private.entity_deletion_result(
  result_code text,
  entity_id uuid,
  dependencies jsonb default '{}'::jsonb
)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select jsonb_build_object(
    'code', result_code,
    'entityId', entity_id,
    'dependencies', dependencies
  );
$$;

create function public.delete_room(target_room_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  target_room public.rooms%rowtype;
  dependency_counts jsonb;
begin
  if private.is_admin() is not true then
    return private.entity_deletion_result('UNAUTHORIZED', target_room_id);
  end if;

  select *
  into target_room
  from public.rooms
  where id = target_room_id
  for update;

  if not found then
    return private.entity_deletion_result('NOT_FOUND', target_room_id);
  end if;

  if target_room.active then
    return private.entity_deletion_result('ENTITY_ACTIVE', target_room_id);
  end if;

  select jsonb_build_object(
    'defaultGroups', (select count(*) from public.groups where default_room_id = target_room_id),
    'scheduleEntries', (select count(*) from public.schedule_entries where room_id = target_room_id)
  )
  into dependency_counts;

  if dependency_counts->>'defaultGroups' <> '0'
    or dependency_counts->>'scheduleEntries' <> '0' then
    return private.entity_deletion_result('ROOM_DELETION_BLOCKED', target_room_id, dependency_counts);
  end if;

  delete from public.rooms where id = target_room_id;
  return private.entity_deletion_result('DELETED', target_room_id);
end;
$$;

create function public.delete_trainer(target_trainer_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  target_trainer public.trainers%rowtype;
  dependency_counts jsonb;
begin
  if private.is_admin() is not true then
    return private.entity_deletion_result('UNAUTHORIZED', target_trainer_id);
  end if;

  select *
  into target_trainer
  from public.trainers
  where id = target_trainer_id
  for update;

  if not found then
    return private.entity_deletion_result('NOT_FOUND', target_trainer_id);
  end if;

  if target_trainer.active then
    return private.entity_deletion_result('ENTITY_ACTIVE', target_trainer_id);
  end if;

  select jsonb_build_object(
    'groupAssignments', (select count(*) from public.group_trainers where trainer_id = target_trainer_id),
    'scheduleEntries', (select count(*) from public.schedule_entries where trainer_id = target_trainer_id),
    'competitionAssignments', (select count(*) from public.competition_trainers where trainer_id = target_trainer_id)
  )
  into dependency_counts;

  if dependency_counts->>'groupAssignments' <> '0'
    or dependency_counts->>'scheduleEntries' <> '0'
    or dependency_counts->>'competitionAssignments' <> '0' then
    return private.entity_deletion_result('TRAINER_DELETION_BLOCKED', target_trainer_id, dependency_counts);
  end if;

  delete from public.trainers where id = target_trainer_id;
  return jsonb_set(
    private.entity_deletion_result('DELETED', target_trainer_id),
    '{linkedAccount}',
    to_jsonb(target_trainer.profile_id is not null)
  );
end;
$$;

create function public.delete_group(target_group_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  target_group public.groups%rowtype;
  dependency_counts jsonb;
begin
  if private.is_admin() is not true then
    return private.entity_deletion_result('UNAUTHORIZED', target_group_id);
  end if;

  select *
  into target_group
  from public.groups
  where id = target_group_id
  for update;

  if not found then
    return private.entity_deletion_result('NOT_FOUND', target_group_id);
  end if;

  if target_group.active then
    return private.entity_deletion_result('ENTITY_ACTIVE', target_group_id);
  end if;

  select jsonb_build_object(
    'studentMemberships', (select count(*) from public.student_groups where group_id = target_group_id),
    'trainerAssignments', (select count(*) from public.group_trainers where group_id = target_group_id),
    'competitionAssociations', (select count(*) from public.competition_groups where group_id = target_group_id),
    'scheduleEntries', (select count(*) from public.schedule_entries where group_id = target_group_id)
  )
  into dependency_counts;

  if dependency_counts->>'studentMemberships' <> '0'
    or dependency_counts->>'trainerAssignments' <> '0'
    or dependency_counts->>'competitionAssociations' <> '0'
    or dependency_counts->>'scheduleEntries' <> '0' then
    return private.entity_deletion_result('GROUP_DELETION_BLOCKED', target_group_id, dependency_counts);
  end if;

  delete from public.groups where id = target_group_id;
  return private.entity_deletion_result('DELETED', target_group_id);
end;
$$;

create function public.delete_student(target_student_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  target_student public.students%rowtype;
  dependency_counts jsonb;
begin
  if private.is_admin() is not true then
    return private.entity_deletion_result('UNAUTHORIZED', target_student_id);
  end if;

  select *
  into target_student
  from public.students
  where id = target_student_id
  for update;

  if not found then
    return private.entity_deletion_result('NOT_FOUND', target_student_id);
  end if;

  if target_student.status <> 'inactive' then
    return private.entity_deletion_result('ENTITY_ACTIVE', target_student_id);
  end if;

  select jsonb_build_object(
    'attendanceRecords', (select count(*) from public.attendance_records where student_id = target_student_id),
    'groupMemberships', (select count(*) from public.student_groups where student_id = target_student_id),
    'competitionParticipants', (select count(*) from public.competition_participants where student_id = target_student_id)
  )
  into dependency_counts;

  if dependency_counts->>'attendanceRecords' <> '0'
    or dependency_counts->>'groupMemberships' <> '0'
    or dependency_counts->>'competitionParticipants' <> '0' then
    return private.entity_deletion_result('STUDENT_DELETION_BLOCKED', target_student_id, dependency_counts);
  end if;

  delete from public.students where id = target_student_id;
  return private.entity_deletion_result('DELETED', target_student_id);
end;
$$;

create function public.delete_schedule_entry(target_schedule_entry_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  target_entry public.schedule_entries%rowtype;
  dependency_counts jsonb;
begin
  if private.is_admin() is not true then
    return private.entity_deletion_result('UNAUTHORIZED', target_schedule_entry_id);
  end if;

  select *
  into target_entry
  from public.schedule_entries
  where id = target_schedule_entry_id
  for update;

  if not found then
    return private.entity_deletion_result('NOT_FOUND', target_schedule_entry_id);
  end if;

  select jsonb_build_object(
    'attendanceRecords', (select count(*) from public.attendance_records where schedule_entry_id = target_schedule_entry_id)
  )
  into dependency_counts;

  if dependency_counts->>'attendanceRecords' <> '0' then
    return private.entity_deletion_result('SCHEDULE_ENTRY_DELETION_BLOCKED', target_schedule_entry_id, dependency_counts);
  end if;

  delete from public.schedule_entries where id = target_schedule_entry_id;
  return private.entity_deletion_result('DELETED', target_schedule_entry_id);
end;
$$;

revoke all on function private.entity_deletion_result(text, uuid, jsonb) from public, anon, authenticated;
revoke all on function public.delete_room(uuid) from public, anon, authenticated;
revoke all on function public.delete_trainer(uuid) from public, anon, authenticated;
revoke all on function public.delete_group(uuid) from public, anon, authenticated;
revoke all on function public.delete_student(uuid) from public, anon, authenticated;
revoke all on function public.delete_schedule_entry(uuid) from public, anon, authenticated;

grant execute on function public.delete_room(uuid) to authenticated;
grant execute on function public.delete_trainer(uuid) to authenticated;
grant execute on function public.delete_group(uuid) to authenticated;
grant execute on function public.delete_student(uuid) to authenticated;
grant execute on function public.delete_schedule_entry(uuid) to authenticated;

revoke delete on public.rooms, public.trainers, public.groups, public.students, public.schedule_entries
from anon, authenticated;

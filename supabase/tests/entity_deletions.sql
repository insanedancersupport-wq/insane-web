begin;

select plan(31);

insert into auth.users (
  id, instance_id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
)
values
  ('91000000-0000-4000-8000-000000000001', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'deletion-admin@example.test', 'not-used', now(), '{}'::jsonb, '{"full_name":"Deletion Admin"}'::jsonb, now(), now()),
  ('91000000-0000-4000-8000-000000000002', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'inactive-admin@example.test', 'not-used', now(), '{}'::jsonb, '{"full_name":"Inactive Admin"}'::jsonb, now(), now()),
  ('91000000-0000-4000-8000-000000000003', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'linked-trainer@example.test', 'not-used', now(), '{}'::jsonb, '{"full_name":"Linked Trainer"}'::jsonb, now(), now());

update public.profiles
set role = 'admin', onboarding_completed_at = now()
where id = '91000000-0000-4000-8000-000000000001';

update public.profiles
set role = 'admin', active = false, onboarding_completed_at = now()
where id = '91000000-0000-4000-8000-000000000002';

insert into public.rooms (id, name, active)
values
  ('92000000-0000-4000-8000-000000000001', 'Unused Room', false),
  ('92000000-0000-4000-8000-000000000002', 'Active Room', true),
  ('92000000-0000-4000-8000-000000000003', 'Referenced Room', false),
  ('92000000-0000-4000-8000-000000000004', 'Attendance Room', true);

insert into public.trainers (id, profile_id, first_name, last_name, active)
values
  ('93000000-0000-4000-8000-000000000001', null, 'Unused', 'Trainer', false),
  ('93000000-0000-4000-8000-000000000002', null, 'Blocked', 'Trainer', false),
  ('93000000-0000-4000-8000-000000000003', '91000000-0000-4000-8000-000000000003', 'Linked', 'Trainer', false);

insert into public.groups (id, name, active, default_room_id)
values
  ('94000000-0000-4000-8000-000000000001', 'Unused Group', false, null),
  ('94000000-0000-4000-8000-000000000002', 'Room Group', false, '92000000-0000-4000-8000-000000000003'),
  ('94000000-0000-4000-8000-000000000003', 'Blocked Group', false, null),
  ('94000000-0000-4000-8000-000000000004', 'Attendance Group', false, null);

insert into public.students (id, first_name, last_name, status)
values
  ('95000000-0000-4000-8000-000000000001', 'Unused', 'Student', 'inactive'),
  ('95000000-0000-4000-8000-000000000002', 'Blocked', 'Student', 'active'),
  ('95000000-0000-4000-8000-000000000003', 'Active', 'Student', 'active');

insert into public.student_groups (student_id, group_id)
values
  ('95000000-0000-4000-8000-000000000002', '94000000-0000-4000-8000-000000000003'),
  ('95000000-0000-4000-8000-000000000003', '94000000-0000-4000-8000-000000000004');

insert into public.group_trainers (group_id, trainer_id)
values
  ('94000000-0000-4000-8000-000000000003', '93000000-0000-4000-8000-000000000002');

insert into public.schedule_entries (
  id, title, entry_type, group_id, trainer_id, room_id, starts_at, ends_at, status
)
values
  ('96000000-0000-4000-8000-000000000001', 'Unused Meeting', 'meeting', null, null, null, now() - interval '2 hours', now() - interval '1 hour', 'scheduled'),
  ('96000000-0000-4000-8000-000000000002', 'Room Meeting', 'meeting', null, null, '92000000-0000-4000-8000-000000000003', now() - interval '2 hours', now() - interval '1 hour', 'scheduled'),
  ('96000000-0000-4000-8000-000000000003', 'Trainer Meeting', 'meeting', null, '93000000-0000-4000-8000-000000000002', null, now() - interval '4 hours', now() - interval '3 hours', 'scheduled'),
  ('96000000-0000-4000-8000-000000000004', 'Group Meeting', 'meeting', '94000000-0000-4000-8000-000000000003', null, null, now() - interval '6 hours', now() - interval '5 hours', 'scheduled'),
  ('96000000-0000-4000-8000-000000000005', 'Attendance Class', 'class', '94000000-0000-4000-8000-000000000004', '93000000-0000-4000-8000-000000000002', '92000000-0000-4000-8000-000000000004', now() - interval '2 hours', now() - interval '1 hour', 'scheduled');

insert into public.attendance_records (schedule_entry_id, student_id, status)
values ('96000000-0000-4000-8000-000000000005', '95000000-0000-4000-8000-000000000003', 'present');
update public.schedule_entries
set status = 'cancelled'
where id = '96000000-0000-4000-8000-000000000005';

insert into public.competitions (id, name, competition_date, status, created_by)
values ('97000000-0000-4000-8000-000000000001', 'Blocked Competition', current_date, 'upcoming', '91000000-0000-4000-8000-000000000001');

insert into public.competition_trainers (competition_id, trainer_id)
values ('97000000-0000-4000-8000-000000000001', '93000000-0000-4000-8000-000000000002');

insert into public.competition_groups (competition_id, group_id)
values ('97000000-0000-4000-8000-000000000001', '94000000-0000-4000-8000-000000000003');

insert into public.competition_participants (competition_id, student_id)
values ('97000000-0000-4000-8000-000000000001', '95000000-0000-4000-8000-000000000002');

update public.students
set status = 'inactive'
where id = '95000000-0000-4000-8000-000000000002';

reset role;
select set_config('request.jwt.claim.sub', '91000000-0000-4000-8000-000000000001', true);
select set_config('request.jwt.claim.role', 'authenticated', true);

select is((public.delete_room('92000000-0000-4000-8000-000000000001')->>'code'), 'DELETED', 'admin can delete an unused inactive room');
select is((public.delete_trainer('93000000-0000-4000-8000-000000000001')->>'code'), 'DELETED', 'admin can delete an unused inactive Trainer record');
select is((public.delete_group('94000000-0000-4000-8000-000000000001')->>'code'), 'DELETED', 'admin can delete an unused inactive group');
select is((public.delete_student('95000000-0000-4000-8000-000000000001')->>'code'), 'DELETED', 'admin can delete an unused inactive student');
select is((public.delete_schedule_entry('96000000-0000-4000-8000-000000000001')->>'code'), 'DELETED', 'admin can delete a schedule entry without attendance');
select is((public.delete_room('92000000-0000-4000-8000-000000000002')->>'code'), 'ENTITY_ACTIVE', 'active room deletion is rejected');
update public.students set status = 'trial' where id = '95000000-0000-4000-8000-000000000003';
select is((public.delete_student('95000000-0000-4000-8000-000000000003')->>'code'), 'ENTITY_ACTIVE', 'trial student deletion is rejected');
update public.students set status = 'active' where id = '95000000-0000-4000-8000-000000000003';
select is((public.delete_room('92000000-0000-4000-8000-000000000003')->'dependencies'->>'defaultGroups'), '1', 'room conflict reports default group references');
select is((public.delete_room('92000000-0000-4000-8000-000000000003')->'dependencies'->>'scheduleEntries'), '1', 'room conflict reports schedule references');
select is((public.delete_trainer('93000000-0000-4000-8000-000000000002')->'dependencies'->>'groupAssignments'), '1', 'Trainer conflict reports group assignments');
select is((public.delete_trainer('93000000-0000-4000-8000-000000000002')->'dependencies'->>'scheduleEntries'), '2', 'Trainer conflict reports schedule references');
select is((public.delete_trainer('93000000-0000-4000-8000-000000000002')->'dependencies'->>'competitionAssignments'), '1', 'Trainer conflict reports competition assignments');
select is((public.delete_group('94000000-0000-4000-8000-000000000003')->'dependencies'->>'studentMemberships'), '1', 'group conflict reports student memberships');
select is((public.delete_group('94000000-0000-4000-8000-000000000003')->'dependencies'->>'trainerAssignments'), '1', 'group conflict reports trainer assignments');
select is((public.delete_group('94000000-0000-4000-8000-000000000003')->'dependencies'->>'competitionAssociations'), '1', 'group conflict reports competition associations');
select is((public.delete_group('94000000-0000-4000-8000-000000000003')->'dependencies'->>'scheduleEntries'), '1', 'group conflict reports schedule references');
select is((public.delete_student('95000000-0000-4000-8000-000000000002')->'dependencies'->>'attendanceRecords'), '0', 'student reports zero attendance references');
select is((public.delete_student('95000000-0000-4000-8000-000000000002')->'dependencies'->>'groupMemberships'), '1', 'student conflict reports group memberships');
select is((public.delete_student('95000000-0000-4000-8000-000000000002')->'dependencies'->>'competitionParticipants'), '1', 'student conflict reports competition participation');
select is((public.delete_schedule_entry('96000000-0000-4000-8000-000000000005')->'dependencies'->>'attendanceRecords'), '1', 'schedule deletion reports attendance references');
select is((public.delete_trainer('93000000-0000-4000-8000-000000000003')->>'linkedAccount'), 'true', 'successful Trainer deletion reports linked account preservation');
select is((select count(*) from public.trainers where id = '93000000-0000-4000-8000-000000000003'), 0::bigint, 'Trainer deletion removes only the Trainer record');
select is((select count(*) from auth.users where id = '91000000-0000-4000-8000-000000000003'), 1::bigint, 'Trainer deletion preserves the linked Auth account');
select is((select count(*) from public.profiles where id = '91000000-0000-4000-8000-000000000003'), 1::bigint, 'Trainer deletion preserves the linked profile and its permissions');

reset role;
select set_config('request.jwt.claim.sub', '91000000-0000-4000-8000-000000000002', true);
select set_config('request.jwt.claim.role', 'authenticated', true);
select is((public.delete_room('92000000-0000-4000-8000-000000000003')->>'code'), 'UNAUTHORIZED', 'inactive administrators cannot delete entities');

set local role authenticated;
select throws_ok(
  $$delete from public.rooms where id = '92000000-0000-4000-8000-000000000003'$$,
  '42501',
  'permission denied for table rooms',
  'direct authenticated DELETE is revoked'
);
select throws_ok(
  $$delete from public.trainers where id = '93000000-0000-4000-8000-000000000002'$$,
  '42501',
  'permission denied for table trainers',
  'direct authenticated Trainer DELETE is revoked'
);
select throws_ok(
  $$delete from public.groups where id = '94000000-0000-4000-8000-000000000003'$$,
  '42501',
  'permission denied for table groups',
  'direct authenticated group DELETE is revoked'
);
select throws_ok(
  $$delete from public.students where id = '95000000-0000-4000-8000-000000000002'$$,
  '42501',
  'permission denied for table students',
  'direct authenticated student DELETE is revoked'
);
select throws_ok(
  $$delete from public.schedule_entries where id = '96000000-0000-4000-8000-000000000005'$$,
  '42501',
  'permission denied for table schedule_entries',
  'direct authenticated schedule-entry DELETE is revoked'
);

set local role anon;
select throws_ok(
  $$select public.delete_room('92000000-0000-4000-8000-000000000003')$$,
  '42501',
  'permission denied for function delete_room',
  'anonymous callers cannot execute deletion RPCs'
);

select * from finish();
rollback;

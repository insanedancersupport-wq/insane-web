create table private.auth_user_deletion_context (
  transaction_id bigint not null,
  user_id uuid not null,
  primary key (transaction_id, user_id)
);

revoke all on table private.auth_user_deletion_context from public, anon, authenticated, service_role;

create function private.mark_auth_user_deletion()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into private.auth_user_deletion_context (transaction_id, user_id)
  values (txid_current(), old.id)
  on conflict do nothing;
  return old;
end;
$$;

revoke execute on function private.mark_auth_user_deletion() from public, anon, authenticated;

create trigger auth_users_mark_deletion
before delete on auth.users
for each row execute function private.mark_auth_user_deletion();

create function private.clear_auth_user_deletion_context()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from private.auth_user_deletion_context
  where transaction_id = txid_current();
  return old;
end;
$$;

revoke execute on function private.clear_auth_user_deletion_context() from public, anon, authenticated;

create constraint trigger auth_users_clear_deletion_context
after delete on auth.users
deferrable initially deferred
for each row execute function private.clear_auth_user_deletion_context();

create or replace function private.validate_attendance_record()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  schedule_record record;
  profile_deletion_cleanup boolean;
begin
  profile_deletion_cleanup := tg_op = 'UPDATE'
    and old.marked_by is not null
    and new.marked_by is null
    and new.id is not distinct from old.id
    and new.schedule_entry_id is not distinct from old.schedule_entry_id
    and new.student_id is not distinct from old.student_id
    and new.status is not distinct from old.status
    and new.notes is not distinct from old.notes
    and new.marked_at is not distinct from old.marked_at
    and new.created_at is not distinct from old.created_at
    and exists (
      select 1
      from private.auth_user_deletion_context as deletion_context
      where deletion_context.transaction_id = txid_current()
        and deletion_context.user_id = old.marked_by
    );

  if profile_deletion_cleanup then
    return new;
  end if;

  if tg_op = 'UPDATE'
    and (
      new.schedule_entry_id is distinct from old.schedule_entry_id
      or new.student_id is distinct from old.student_id
    ) then
    raise exception 'Attendance records cannot be moved to another class or student.'
      using errcode = '23514';
  end if;

  select
    schedule_entry.entry_type,
    schedule_entry.group_id,
    schedule_entry.starts_at,
    schedule_entry.status
  into schedule_record
  from public.schedule_entries as schedule_entry
  where schedule_entry.id = new.schedule_entry_id;

  if not found then
    raise exception 'The scheduled class does not exist.'
      using errcode = '23503';
  end if;

  if schedule_record.entry_type <> 'class' then
    raise exception 'Attendance is available only for class entries.'
      using errcode = '23514';
  end if;

  if schedule_record.status = 'cancelled' then
    raise exception 'Attendance cannot be changed for a cancelled class.'
      using errcode = '23514';
  end if;

  if schedule_record.starts_at > now() then
    raise exception 'Attendance can be marked only after the class has started.'
      using errcode = '23514';
  end if;

  if tg_op = 'INSERT'
    and not exists (
      select 1
      from public.student_groups as student_group
      where student_group.group_id = schedule_record.group_id
        and student_group.student_id = new.student_id
    )
    and not exists (
      select 1
      from public.attendance_records as attendance_record
      where attendance_record.schedule_entry_id = new.schedule_entry_id
        and attendance_record.student_id = new.student_id
    ) then
    raise exception 'The student is not currently assigned to this class group.'
      using errcode = '23514';
  end if;

  return new;
end;
$$;

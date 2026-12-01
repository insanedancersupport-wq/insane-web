grant select (id, assigned_to, created_by)
on public.tasks to service_role;

grant select (id, created_by)
on public.competitions to service_role;

grant select (id, created_by)
on public.competition_results to service_role;

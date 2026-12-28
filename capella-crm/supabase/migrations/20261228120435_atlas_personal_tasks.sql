-- Personal tasks are separate from prospect follow-ups and commercial activity.
create table public.atlas_personal_tasks (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 200 and title ~ '[^[:space:]]'),
  due_on date check (due_on between date '0001-01-01' and date '9999-12-31'),
  done boolean not null default false,
  created_at timestamptz not null default now(),
  completed_at timestamptz,
  revision integer not null default 1,
  check (done = (completed_at is not null))
);
create index atlas_tasks_due on public.atlas_personal_tasks(owner_id, done, due_on asc nulls last, created_at desc, id);
create index atlas_tasks_done on public.atlas_personal_tasks(owner_id, completed_at desc, id) where done;

create function private.atlas_task_revision() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
  new.revision:=old.revision+1;
  if new.done is distinct from old.done then
    new.completed_at:=case when new.done then now() else null end;
  end if;
  return new;
end $$;
revoke all on function private.atlas_task_revision() from public,anon,authenticated;
create trigger atlas_task_edit before update on public.atlas_personal_tasks
for each row execute function private.atlas_task_revision();

alter table public.atlas_personal_tasks enable row level security;
revoke all on public.atlas_personal_tasks from public,anon,authenticated;
grant select, delete on public.atlas_personal_tasks to authenticated;
grant insert (id,owner_id,title,due_on), update (title,due_on,done)
  on public.atlas_personal_tasks to authenticated;

-- The same predicate applies to existing rows and to inserted or updated values.
-- An administrator using either workspace has only their own personal list.
create policy atlas_tasks_owner_only on public.atlas_personal_tasks for all to authenticated
using (
  owner_id=(select auth.uid()) and (select exists (
    select 1 from public.profiles p where p.id=(select auth.uid())
      and p.is_active and p.archived_at is null and not p.must_change_password
      and p.permissions && array['crm','terrain','administration']::text[]
  ))
)
with check (
  owner_id=(select auth.uid()) and (select exists (
    select 1 from public.profiles p where p.id=(select auth.uid())
      and p.is_active and p.archived_at is null and not p.must_change_password
      and p.permissions && array['crm','terrain','administration']::text[]
  ))
);

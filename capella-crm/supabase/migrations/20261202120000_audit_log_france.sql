-- Historique générique France : trace toute modification des prospects
-- (équivalent de be_contract_history côté France) pour l'audit et les agents IA.
-- À appliquer manuellement (Supabase Dashboard > SQL Editor, ou `supabase db push`).

create table if not exists public.audit_log (
  id bigint generated always as identity primary key,
  table_name text not null,
  row_id uuid not null,
  action text not null check (action in ('INSERT', 'UPDATE', 'DELETE')),
  changed_by uuid,
  before_data jsonb,
  after_data jsonb,
  created_at timestamptz not null default now()
);

create index if not exists audit_log_row_idx
  on public.audit_log (table_name, row_id, created_at desc);

create or replace function public.track_row_changes()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if (tg_op = 'DELETE') then
    insert into public.audit_log (table_name, row_id, action, changed_by, before_data)
    values (tg_table_name, old.id, tg_op, auth.uid(), to_jsonb(old));
    return old;
  elsif (tg_op = 'UPDATE') then
    insert into public.audit_log (table_name, row_id, action, changed_by, before_data, after_data)
    values (tg_table_name, new.id, tg_op, auth.uid(), to_jsonb(old), to_jsonb(new));
    return new;
  else
    insert into public.audit_log (table_name, row_id, action, changed_by, after_data)
    values (tg_table_name, new.id, tg_op, auth.uid(), to_jsonb(new));
    return new;
  end if;
end;
$$;

drop trigger if exists prospects_audit on public.prospects;
create trigger prospects_audit
  after insert or update or delete on public.prospects
  for each row execute function public.track_row_changes();

alter table public.audit_log enable row level security;

drop policy if exists "admin_read_audit" on public.audit_log;
create policy "admin_read_audit"
  on public.audit_log for select
  using (is_admin());

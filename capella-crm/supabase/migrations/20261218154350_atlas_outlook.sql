-- Les deux fournisseurs gardent leurs propres identifiants distants et leurs historiques.
alter table public.email_accounts
  add column provider text not null default 'gmail' check (provider in ('gmail','outlook')),
  add column microsoft_user_id text,
  add column connection_version uuid not null default gen_random_uuid(),
  add column selected_at timestamptz,
  add column checked_at timestamptz,
  add column disconnected_at timestamptz,
  add column connection_error text check (connection_error in ('reauth','temporary','configuration')),
  drop constraint email_accounts_email_key,
  add constraint email_accounts_provider_email_key unique(provider,email);
create unique index email_accounts_microsoft_identity on public.email_accounts(microsoft_user_id)
  where microsoft_user_id is not null;

create table public.atlas_microsoft_settings (
  singleton boolean primary key default true check(singleton),
  client_id text not null, tenant_id text not null, secret_enc text not null,
  updated_at timestamptz not null default now()
);
create table public.atlas_mail_events (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.email_accounts(id) on delete cascade,
  event text not null check(event in ('connected','disconnected','reauth','temporary','configuration','restored')),
  at_time timestamptz not null default now()
);
create index atlas_mail_events_recent on public.atlas_mail_events(at_time desc);
create index atlas_mail_events_account on public.atlas_mail_events(account_id);
alter table public.atlas_microsoft_settings enable row level security;
alter table public.atlas_mail_events enable row level security;
revoke all on public.atlas_microsoft_settings, public.atlas_mail_events from public, anon, authenticated;
grant select,insert,update on public.atlas_microsoft_settings to service_role;
grant insert,select on public.atlas_mail_events to service_role;
grant select on public.atlas_mail_events to authenticated;
create policy mail_events_admin on public.atlas_mail_events for select to authenticated
  using ((select public.is_admin()));

-- Historiser les transitions, jamais les jetons ni les messages.
create function private.atlas_mail_transition() returns trigger
  language plpgsql set search_path = '' as $$
declare action text;
begin
  if new.provider <> 'outlook' then return new; end if;
  if tg_op = 'INSERT' or new.connected_at is distinct from old.connected_at then action := 'connected';
  elsif new.is_active is false and old.is_active then action := 'disconnected';
  elsif new.connection_error is distinct from old.connection_error then
    action := coalesce(new.connection_error,'restored');
  end if;
  if action is not null then
    insert into public.atlas_mail_events(account_id,event) values (new.id,action);
  end if;
  return new;
end $$;
revoke all on function private.atlas_mail_transition() from public, anon, authenticated;
create trigger atlas_mail_transition after insert or update on public.email_accounts
  for each row execute function private.atlas_mail_transition();

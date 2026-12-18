-- Les identifiants OVH restent dans la colonne chiffrée, accessible uniquement au serveur.
alter table public.email_accounts
  drop constraint email_accounts_provider_check,
  add constraint email_accounts_provider_check check (provider in ('gmail','outlook','ovh')),
  add constraint ovh_personal_only check (provider <> 'ovh' or
    (not is_shared and email = lower(email) and email like '%@smart-electricite.fr')),
  add column ovh_cursor jsonb;
alter table public.email_messages
  alter column prospect_id drop not null,
  add column imap_ref jsonb,
  add column affaire_id uuid references public.affaires(id) on delete set null,
  add constraint email_single_target check(prospect_id is null or affaire_id is null);
create index email_affaire_history on public.email_messages(affaire_id,sent_at desc) where affaire_id is not null;
create index email_box_thread on public.email_messages(email_account_id,gmail_thread_id);
create index prospects_mail_match on public.prospects(lower(btrim(mail))) where deleted_at is null;
create index affaires_mail_match on public.affaires(lower(btrim(mail))) where deleted_at is null;

-- Le parcours OVH est inclus dans Vente et Terrain, sans ajouter de droit global aux profils.
alter policy permissions_read on public.email_accounts using (
  (select public.is_admin()) or (select private.has_permission('email')) or
  (provider='ovh' and owner_profile_id=(select auth.uid()) and
    ((select private.has_permission('crm')) or (select private.has_permission('terrain'))))
);
alter policy permissions_read on public.email_messages using (
  (select public.is_admin()) or (select private.has_permission('email')) or
  exists(select 1 from public.email_accounts a where a.id=email_messages.email_account_id
    and a.provider='ovh' and a.owner_profile_id=(select auth.uid()))
);
-- Le suivi des connexions ne donne jamais accès aux conversations OVH d'un autre titulaire.
alter policy email_messages_read on public.email_messages using (
  exists (select 1 from public.email_accounts a where a.id=email_messages.email_account_id and a.provider='ovh'
    and a.owner_profile_id=(select auth.uid()) and (
      (email_messages.prospect_id is null and email_messages.affaire_id is null)
      or exists (select 1 from public.prospects p where p.id=email_messages.prospect_id and p.deleted_at is null)
      or exists (select 1 from public.affaires d where d.id=email_messages.affaire_id and d.deleted_at is null)
    ))
  or (not exists(select 1 from public.email_accounts a where a.id=email_messages.email_account_id and a.provider='ovh')
    and ((select public.is_admin()) or (public.can_access_email_account(email_account_id,false)
      and ((select public.can_view_all()) or exists(select 1 from public.prospects p where p.id=email_messages.prospect_id
        and p.deleted_at is null and p.assigned_to=(select auth.uid()))))))
);
-- Toutes les écritures passent par les routes qui vérifient le propriétaire et le dossier.
revoke insert, update, delete on public.email_messages from public, anon, authenticated;

-- Une adresse n'est associée automatiquement que si elle désigne un seul dossier visible.
-- Les contrats issus d'une même fiche partagent son historique.
create function public.ovh_mail_matches(p_addresses text[])
returns table(address text, target text)
language sql stable security invoker set search_path = '' as $$
  with requests as (select distinct lower(btrim(addr)) as addr from unnest(p_addresses[1:200]) addr),
  candidates as (
    select r.addr,p.id::text as dest from requests r join public.prospects p
      on lower(btrim(p.mail))=r.addr where p.deleted_at is null
    union
    select r.addr,coalesce(p.id::text,'affaire-'||a.id::text) from requests r join public.affaires a
      on lower(btrim(a.mail))=r.addr left join public.prospects p on p.id=a.prospect_id and p.deleted_at is null
      where a.deleted_at is null
  )
  select addr,min(dest) from candidates where addr<>'' group by addr having count(*)=1
$$;
revoke all on function public.ovh_mail_matches(text[]) from public,anon;
grant execute on function public.ovh_mail_matches(text[]) to authenticated;

-- Compteur par profil pour limiter les tentatives de connexion manuelle.
create table public.ovh_connection_attempts(
  profile_id uuid not null references public.profiles(id) on delete cascade,
  minute_at timestamptz not null, attempts integer not null,
  primary key(profile_id)
);
alter table public.ovh_connection_attempts enable row level security;
revoke all on public.ovh_connection_attempts from public,anon,authenticated;
grant select,insert,update on public.ovh_connection_attempts to service_role;
create function public.ovh_connection_allowed(p_profile uuid) returns boolean
language sql volatile security invoker set search_path='' as $$
  insert into public.ovh_connection_attempts as a values (p_profile,date_trunc('minute',now()),1)
  on conflict(profile_id) do update set minute_at=excluded.minute_at,
    attempts=case when a.minute_at=excluded.minute_at then a.attempts+1 else 1 end
  returning attempts<=5
$$;
revoke all on function public.ovh_connection_allowed(uuid) from public,anon,authenticated;
grant execute on function public.ovh_connection_allowed(uuid) to service_role;

-- Historiser les transitions, jamais les jetons ni les messages.
create or replace function private.atlas_mail_transition() returns trigger
  language plpgsql set search_path = '' as $$
declare action text;
begin
  if new.provider not in ('outlook','ovh') then return new; end if;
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

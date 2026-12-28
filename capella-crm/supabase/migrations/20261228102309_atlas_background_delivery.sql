-- Infrastructure is installed where supported. No job is scheduled by replay.
do $install$
begin
 if exists(select from pg_available_extensions where name='pg_cron')
    and exists(select from pg_available_extensions where name='pg_net') then
   create extension if not exists pg_cron;
   create extension if not exists pg_net with schema extensions;
 end if;
end $install$;

-- Existing rows never become eligible, even if an old browser retries the full queue.
alter table public.crm_notifications add column delivery_enabled boolean not null default false;
alter table public.crm_notifications alter column delivery_enabled set default true;
create function private.atlas_protect_history() returns trigger language plpgsql set search_path='' as $$
begin
 if not old.delivery_enabled then
   new.delivery_enabled:=false;
   if new.email_status='sending' and old.email_status is distinct from 'sending' then return null; end if;
 end if;
 return new;
end $$;
revoke all on function private.atlas_protect_history() from public,anon,authenticated;
create trigger atlas_protect_history before update on public.crm_notifications
 for each row execute function private.atlas_protect_history();
create index atlas_acd_waiting on public.crm_notifications(created_at)
 where delivery_enabled and acd_request_id is not null and email_status in ('pending','failed') and acd_attempts<3;

-- Only the server can reserve explicitly confirmed previews. Message content
-- is discarded after processing/cancellation or on expiry, not kept as a draft.
create table public.terrain_mail_dispatch(
 item_id uuid primary key references public.terrain_mail_items(id) on delete cascade,
 owner_id uuid not null references public.profiles(id) on delete cascade,
 batch_id uuid not null, seq integer not null,
 payload jsonb not null, created_at timestamptz not null default now(), claimed_at timestamptz
);
alter table public.terrain_mail_dispatch enable row level security;
revoke all on public.terrain_mail_dispatch from public,anon,authenticated;
grant select,insert,update,delete on public.terrain_mail_dispatch to service_role;
create index terrain_dispatch_order on public.terrain_mail_dispatch(owner_id,batch_id,created_at,seq);
create unique index terrain_dispatch_single on public.terrain_mail_dispatch(owner_id,batch_id) where claimed_at is not null;

create function public.atlas_next_dispatch() returns setof public.terrain_mail_dispatch
 language sql security invoker set search_path='' as $$
 update public.terrain_mail_dispatch q set claimed_at=now() where item_id=(
   select j.item_id from public.terrain_mail_dispatch j
    where j.created_at>now()-interval '2 hours' and j.claimed_at is null
      and not exists(select from public.terrain_mail_dispatch active where active.owner_id=j.owner_id
        and active.batch_id=j.batch_id and active.claimed_at is not null)
    order by j.created_at,j.seq,j.item_id limit 1 for update skip locked
 ) returning q.*
$$;
revoke all on function public.atlas_next_dispatch() from public,anon,authenticated;
grant execute on function public.atlas_next_dispatch() to service_role;

-- A one-use wakeup conveys no recipient, message, or reusable API credential.
create table private.atlas_wakeups(ticket uuid primary key default gen_random_uuid(), expires timestamptz not null);
alter table private.atlas_wakeups enable row level security;
revoke all on private.atlas_wakeups from public,anon,authenticated,service_role;
grant delete,select on private.atlas_wakeups to service_role;
grant usage on schema private to service_role;
create function public.atlas_claim_wakeup(p_ticket uuid) returns boolean language sql security invoker set search_path='' as $$
 with claimed as (delete from private.atlas_wakeups where ticket=p_ticket and expires>now() returning ticket)
 select exists(select from claimed)
$$;
revoke all on function public.atlas_claim_wakeup(uuid) from public,anon,authenticated;
grant execute on function public.atlas_claim_wakeup(uuid) to service_role;

-- Installed separately from activation so a restore or preview never sends mail.
create function private.atlas_tick() returns void language plpgsql security invoker set search_path='' as $$
declare token uuid;
begin
 delete from private.atlas_wakeups where expires<=now();
 -- A lost worker may have submitted DATA. Stop that batch for human review.
 update public.terrain_mail_items i set state='uncertain' from public.terrain_mail_dispatch q
 where q.item_id=i.id and q.claimed_at<now()-interval '5 minutes' and i.state='sending';
 delete from public.terrain_mail_dispatch q where q.created_at<=now()-interval '2 hours' or exists(
   select from public.terrain_mail_dispatch abandoned where abandoned.owner_id=q.owner_id and abandoned.batch_id=q.batch_id
   and abandoned.claimed_at<now()-interval '5 minutes');
 if not exists(select from public.terrain_mail_dispatch where claimed_at is null)
   and not exists(select from public.crm_notifications n
     where n.delivery_enabled and n.acd_request_id is not null and n.email_status in ('pending','failed')
       and n.acd_attempts<3 and n.created_at<now()-interval '1 minute'
       and (n.email_attempt_at is null or n.email_attempt_at<now()-interval '5 minutes')
       and exists(select from public.acd_request_meters m where m.request_id=n.acd_request_id))
 then return; end if;
 insert into private.atlas_wakeups(expires) values(now()+interval '60 seconds') returning ticket into token;
 perform net.http_post(url:='https://crm.capellaenergy.fr/api/atlas/delivery',
   headers:=jsonb_build_object('Content-Type','application/json','x-atlas-worker','delivery'),
   body:=jsonb_build_object('ticket',token),timeout_milliseconds:=55000);
end $$;
revoke all on function private.atlas_tick() from public,anon,authenticated,service_role;

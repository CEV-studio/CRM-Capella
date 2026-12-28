-- Private relay bookkeeping. Only the existing permission-checked RPC can use it.
create table harvey_pilot.pacing(
 owner_id uuid primary key references public.profiles(id) on delete cascade,
 next_slot timestamptz not null
);
alter table harvey_pilot.pacing enable row level security;
revoke all on harvey_pilot.pacing from public,anon,authenticated;
create index harvey_jobs_owner_expiry on harvey_pilot.jobs(owner_id,expires);
create index harvey_relay_account on harvey_pilot.relay(account_id);

CREATE OR REPLACE FUNCTION harvey_pilot.crm_exchange(action text, ticket uuid, data text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare uid uuid:=auth.uid(); cfg harvey_pilot.relay; value text; due timestamptz; at_time timestamptz;
begin
 if action='enabled' then
   return jsonb_build_object('enabled',harvey_pilot.allowed(uid) and exists(
     select from harvey_pilot.relay where singleton and mode='continuous'));
 end if;
 if not harvey_pilot.allowed(uid) then raise insufficient_privilege; end if;
 if action='result' then
   delete from harvey_pilot.jobs where id=ticket and owner_id=uid and expires>now() and reply is not null
     returning reply into value;
   return jsonb_build_object('reply',value);
 end if;
 select * into cfg from harvey_pilot.relay where singleton for update;
 if not found or cfg.mode<>'continuous' or cfg.last_seen is null or cfg.last_seen<now()-interval '30 seconds' then return null; end if;
 if action='info' then return jsonb_build_object('key',cfg.public_key,'mode',cfg.mode); end if;
 -- The existing singleton lock serializes admission including the queue cap.
 if action is distinct from 'ask' or ticket is null or data is null or octet_length(data) not between 530 and 4500
  or exists(select from harvey_pilot.jobs where expires>now() and owner_id=uid and reply is null)
  or (select count(*) from harvey_pilot.jobs where expires>now() and reply is null)>=3
  then return null; end if;
 -- Burst of six starts per user, then one credit every three seconds.
 -- Charge successful inserts only. No prompts, tokens or replies in this table.
 at_time:=clock_timestamp();
 select next_slot into due from harvey_pilot.pacing where owner_id=uid;
 if due>at_time+interval '15 seconds' then
   return jsonb_build_object('accepted',false,'retry_ms',
      ceil(extract(epoch from due-at_time-interval '15 seconds')*1000)::integer);
 end if;
 insert into harvey_pilot.jobs(id,owner_id,expires,payload,mode)
   values(ticket,uid,now()+interval '55 seconds',data,cfg.mode) on conflict do nothing;
 if not found then return null; end if;
 insert into harvey_pilot.pacing(owner_id,next_slot)
   values(uid,greatest(at_time,due)+interval '3 seconds')
   on conflict(owner_id) do update set next_slot=excluded.next_slot;
 update harvey_pilot.relay set last_request=now() where singleton;
 return jsonb_build_object('accepted',true);
end $function$;

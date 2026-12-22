-- Droit explicite, indépendant des applications et des étiquettes.
alter table public.profiles drop constraint profiles_permissions_known;
alter table public.profiles add constraint profiles_permissions_known check (
 permissions <@ array['administration','crm','terrain','comptabilite','apporteur','adv','qualite','equipe',
 'belgique_lecture','belgique_centre','belgique_encodage','email','crm_gestion','crm_lecture_globale','export','harvey']::text[]
 and array_position(permissions,null::text) is null
);

-- Le pilote est provisionné indépendamment du CRM. Une base neuve démarre
-- sans relais configuré et sans utilisateur autorisé.
create schema if not exists harvey_pilot;
create table if not exists harvey_pilot.relay(
 singleton boolean primary key default true check(singleton),account_id uuid references public.profiles(id),
 public_key text not null, worker_digest text not null,mode text not null,
 last_seen timestamptz,last_request timestamptz
);
create table if not exists harvey_pilot.jobs(
 id uuid primary key,owner_id uuid not null references public.profiles(id) on delete cascade,
 expires timestamptz not null,payload text,reply text,claimed boolean not null default false,mode text not null
);
alter table harvey_pilot.relay enable row level security;
alter table harvey_pilot.jobs enable row level security;
revoke all on harvey_pilot.relay,harvey_pilot.jobs from public,anon,authenticated;

-- Conserver uniquement l'autorisation du pilote existant, sans choisir d'autre compte.
update public.profiles p set permissions=array_append(p.permissions,'harvey')
 from harvey_pilot.relay r where r.singleton and r.account_id=p.id and p.is_active
 and p.archived_at is null and not p.must_change_password and p.permissions && array['crm','administration']::text[]
 and not ('harvey'=any(p.permissions));

create or replace function harvey_pilot.allowed(actor uuid) returns boolean
 language sql stable set search_path='' as $$
 select exists(select from public.profiles where id=actor and is_active and archived_at is null
   and not must_change_password and 'harvey'=any(permissions))
$$;
revoke all on function harvey_pilot.allowed(uuid) from public,anon,authenticated;

create or replace function harvey_pilot.revoke_pending() returns trigger
 language plpgsql security definer set search_path='' as $$
begin
 if not new.is_active or new.archived_at is not null or new.must_change_password or not ('harvey'=any(new.permissions)) then
   delete from harvey_pilot.jobs where owner_id=new.id;
 end if;
 return new;
end $$;
revoke all on function harvey_pilot.revoke_pending() from public,anon,authenticated;
create trigger harvey_revoke_pending after update of permissions,is_active,archived_at,must_change_password
 on public.profiles for each row execute function harvey_pilot.revoke_pending();

create or replace function harvey_pilot.crm_exchange(action text,ticket uuid,data text)
 returns jsonb language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid(); cfg harvey_pilot.relay; value text;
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
 -- Conserver le plafond global du pilote. Un résultat prêt ne bloque pas le compte suivant.
 if action is distinct from 'ask' or ticket is null or data is null or octet_length(data) not between 530 and 4500
  or cfg.last_request>now()-interval '8 seconds'
  or exists(select from harvey_pilot.jobs where expires>now() and owner_id=uid and reply is null)
  or (select count(*) from harvey_pilot.jobs where expires>now() and reply is null)>=3
  then return null; end if;
 insert into harvey_pilot.jobs(id,owner_id,expires,payload,mode)
   values(ticket,uid,now()+interval '55 seconds',data,cfg.mode) on conflict do nothing;
 if not found then return null; end if;
 update harvey_pilot.relay set last_request=now() where singleton;
 return jsonb_build_object('accepted',true);
end $$;

CREATE OR REPLACE FUNCTION harvey_pilot.agent_exchange(proof text, ticket uuid, data text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare job harvey_pilot.jobs;
begin
 if proof is null or octet_length(proof) <> 64 or not exists(select 1 from harvey_pilot.relay where singleton and worker_digest=encode(sha256(convert_to(proof,'UTF8')),'hex'))
 then raise insufficient_privilege; end if;
 delete from harvey_pilot.jobs where expires<=now();
 update harvey_pilot.relay set last_seen=now() where singleton and (last_seen is null or last_seen<now()-interval '10 seconds');
 if ticket is not null then
  if data is null or octet_length(data)>9000 then return null; end if;
  update harvey_pilot.jobs set reply=data where id=ticket and claimed and reply is null and harvey_pilot.allowed(owner_id);
  return jsonb_build_object('accepted',found);
 end if;
 select * into job from harvey_pilot.jobs j where not claimed and j.mode='continuous' and exists(select from harvey_pilot.relay r where r.singleton and r.mode=j.mode ) and expires>now()+interval '25 seconds'
  and harvey_pilot.allowed(j.owner_id)
  order by expires,id limit 1 for update skip locked;
 if not found then return null; end if;
 update harvey_pilot.jobs set claimed=true,payload=null where id=job.id;
 return jsonb_build_object('id',job.id,'payload',job.payload,'mode',job.mode);
end $function$;

revoke all on function harvey_pilot.crm_exchange(text,uuid,text),harvey_pilot.agent_exchange(text,uuid,text) from public,anon,authenticated;
grant execute on function harvey_pilot.crm_exchange(text,uuid,text) to authenticated;
grant execute on function harvey_pilot.agent_exchange(text,uuid,text) to anon;

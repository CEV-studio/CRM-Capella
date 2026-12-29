-- Single source of truth for new quote requests, regardless of entry point.
-- No replay of historical deals. Only the operator can explicitly target one.
alter table public.crm_notifications
  add column quote_affaire_id uuid references public.affaires(id) on delete cascade,
  add constraint atlas_notification_origin check (quote_affaire_id is null or acd_request_id is null),
  add constraint atlas_quote_recipient unique(quote_affaire_id,recipient_id);

create function private.atlas_notify_quote(p_deal uuid,p_target uuid default null)
returns void language sql security definer set search_path='' as $$
 insert into public.crm_notifications
  (recipient_id,actor_id,dossier_id,quote_affaire_id,title,body,href,email_to,email_status)
 select p.id,coalesce(auth.uid(),a.created_by),d.id,a.id,'Nouvelle demande de cotation',
  coalesce(a.ref,'Cotation') || ' · ' || left(regexp_replace(a.raison_sociale,'[[:cntrl:]]',' ','g'),160)
  || E'\nDemandeur · ' || left(regexp_replace(coalesce(owner.full_name,'Non renseigné'),'[[:cntrl:]]',' ','g'),100)
  || E'\nDemandée le ' || to_char(a.created_at at time zone 'Europe/Paris','DD/MM/YYYY "à" HH24:MI') || ' (Paris)',
  '/adv/' || a.id,p.email,
  case when ('administration'=any(p.permissions) and p.email='jeremy@capellaenergy.fr')
    or (d.id is not null and 'adv'=any(p.permissions) and not 'administration'=any(p.permissions))
    then 'pending' else 'none' end
 from public.affaires a
 join public.profiles owner on owner.id=a.commercial_id
 left join public.partner_dossiers d on d.prospect_id=a.prospect_id and d.terrain_at is null
 join public.profiles p on p.is_active and p.archived_at is null
   and p.permissions && array['administration','adv']::text[]
 where a.id=p_deal and a.deleted_at is null and a.stage='Demande de cotation'
   and (p_target is null or p.id=p_target)
   and exists(select from public.acd_requests r where r.prospect_id=a.prospect_id and r.status='terminee')
   and not exists(select from public.pieces_jointes j where j.affaire_id=a.id and j.type='Offre')
 on conflict (quote_affaire_id,recipient_id) do nothing;
$$;
revoke all on function private.atlas_notify_quote(uuid,uuid) from public,anon,authenticated,service_role;

create function private.atlas_new_quote()
returns trigger language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is not null and public.is_active_user() then
   perform private.atlas_notify_quote(new.id);
 end if;
 return new;
end $$;
revoke all on function private.atlas_new_quote() from public,anon,authenticated,service_role;
create trigger atlas_new_quote after insert on public.affaires
 for each row when (new.stage='Demande de cotation') execute function private.atlas_new_quote();

-- The partner portal still calls this after creating the deal. Keep all other
-- partner events unchanged, but never create a second alert for the same quote.
CREATE OR REPLACE FUNCTION private.partner_notify(p_dossier uuid, p_title text, p_body text, p_admin boolean)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  new_acd boolean := p_admin and p_title='Nouvelle demande d’ACD';
begin
  if auth.uid() is null or not public.is_active_user() then
    raise exception 'Non autorisé';
  end if;
  if p_admin and p_title='Nouvelle demande de cotation' then return; end if;
  insert into public.crm_notifications(recipient_id,actor_id,dossier_id,title,body,href,email_to,email_status)
  select p.id,auth.uid(),d.id,p_title,p_body,
    case when p_admin and p_title in ('Nouvelle demande d’ACD','Renvoi d’ACD demandé')
      then '/admin/acd' else '/partenaires/dossiers/' || d.id end,
    case when p_admin and 'administration'=any(p.permissions) then 'jeremy@capellaenergy.fr' else p.email end,
    case when new_acd and 'administration'=any(p.permissions) then 'none' else 'pending' end
  from public.partner_dossiers d
  join public.profiles p on ((p_admin and p.permissions && array['administration','adv']::text[]) or (not p_admin and p.id=d.owner_id))
  where d.id=p_dossier and p.is_active
    and not (new_acd and p.email='jeremy@capellaenergy.fr' and 'administration'=any(p.permissions));
end;
$function$;

-- One row per deal, plus assigned leads without a current deal. Keep the
-- reservoir out. Classify the record itself, never the owner's permissions.
create function public.atlas_team_overview(
 p_channel text default '',p_owner uuid default null,p_bucket text default '',
 p_search text default '',p_page integer default 1
) returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare result jsonb;
begin
 if auth.uid() is null or not public.is_active_user() or not public.is_admin() then
   raise exception 'Accès refusé' using errcode='42501';
 end if;
 with channels as materialized (
  select lead,case when bool_or(channel='terrain') then 'terrain' else 'apporteur' end channel
  from private.atlas_channels() group by lead
 ), latest as (
  select distinct on (prospect_id) prospect_id,status,id,requested_by,submitted_at
  from public.acd_requests order by prospect_id,submitted_at desc,id
 ), records as (
  select coalesce(a.id,p.id) id,a.id deal,p.id lead,d.id partner,
   coalesce(c.channel,case when d.terrain_at is not null then 'terrain' when d.id is not null then 'apporteur' else 'crm' end) channel,
   coalesce(a.commercial_id,d.owner_id,p.assigned_to,r.requested_by) owner_id,
   coalesce(nullif(trim(a.raison_sociale),''),nullif(trim(p.raison_sociale),''),d.company_name,
     nullif(trim(concat_ws(' ',p.prenom,p.nom)),''),p.mail,p.ref,'Sans nom') company,
   coalesce(a.ref,p.ref) ref,coalesce(a.stage,p.stage) stage,r.status acd_status,
   case when a.id is null then r.id end acd,
   greatest(a.updated_at,p.updated_at,r.submitted_at) changed,
   coalesce(a.date_relance,p.next_action_date) due,
   exists(select from public.pieces_jointes j where j.affaire_id=a.id and j.type='Offre') pdf
  from (select * from public.prospects where deleted_at is null) p
  full join (select * from public.affaires where deleted_at is null) a on a.prospect_id=p.id
  left join channels c on c.lead=coalesce(a.prospect_id,p.id)
  left join public.partner_dossiers d on d.prospect_id=coalesce(a.prospect_id,p.id)
  left join latest r on r.prospect_id=p.id
  where a.id is not null or p.assigned_to is not null or d.owner_id is not null or r.requested_by is not null
 ), entries as materialized (
  select r.*,u.full_name as person,
   case when stage='KO' then 'ko' when deal is not null then
     case when stage='Signé' then 'signed' when stage='RIB' then 'contract'
          when pdf then 'shared' else 'quote' end
     when acd_status='terminee' then 'ready'
     when acd_status in ('a_traiter','en_cours','envoyee') then 'acd'
     else 'lead' end bucket
  from records r left join public.profiles u on u.id=r.owner_id
 ), people as (
  select id,full_name from public.profiles
   where archived_at is null and is_active and
    (case when p_channel='' then permissions && array['crm','terrain','apporteur']::text[]
          else p_channel=any(permissions) end)
  union select owner_id,person from entries where p_channel='' or channel=p_channel
 ), team as materialized (
  select * from entries where p_channel='' or channel=p_channel
 ), scores as (
  select p.id,p.full_name,count(t.id) total,
   count(*) filter(where bucket='lead') leads,
   count(*) filter(where bucket in ('acd','ready')) acds,
   count(*) filter(where bucket='quote') quotes,
   count(*) filter(where bucket='shared') shared,
   count(*) filter(where bucket='contract') contracts,
   count(*) filter(where bucket='signed') signed,
   count(*) filter(where bucket='ko') lost
  from people p left join team t on t.owner_id=p.id
  group by p.id,p.full_name
 ), selection as materialized (
  select * from team where (p_owner is null or owner_id=p_owner)
    and (p_bucket='' or bucket=p_bucket or (p_bucket='acds' and bucket in ('acd','ready')))
    and (p_search='' or strpos(lower(concat_ws(' ',company,ref,person,stage)),lower(left(p_search,100)))>0)
 ), windowed as (
  select id,deal,lead,partner,channel,person,company,ref,stage,acd_status,acd,changed,due,bucket
  from selection order by (bucket='quote') desc,changed desc nulls last,id
  limit 25 offset (greatest(1,least(p_page,100000))-1)*25
 )
 select jsonb_build_object(
   'totals',(select jsonb_build_object('all',count(*),'crm',count(*) filter(where channel='crm'),
     'terrain',count(*) filter(where channel='terrain'),'apporteur',count(*) filter(where channel='apporteur')) from entries),
   'people',coalesce((select jsonb_agg(s order by s.total desc,s.full_name,s.id) from scores s),'[]'),
   'count',(select count(*) from selection),
   'rows',coalesce((select jsonb_agg(w order by (w.bucket='quote') desc,w.changed desc nulls last,w.id) from windowed w),'[]')
 ) into result;
 return result;
end $$;
revoke all on function public.atlas_team_overview(text,uuid,text,text,integer) from public,anon;
grant execute on function public.atlas_team_overview(text,uuid,text,text,integer) to authenticated;

-- Extend the current wakeup predicate without enabling any historical row.
create index atlas_quote_delivery on public.crm_notifications(created_at)
 where delivery_enabled and quote_affaire_id is not null and email_status in ('pending','failed') and acd_attempts<3;
create or replace function private.atlas_tick() returns void language plpgsql security invoker set search_path='' as $$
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
     where n.delivery_enabled and (n.acd_request_id is not null or n.quote_affaire_id is not null) and n.email_status in ('pending','failed')
       and n.acd_attempts<3 and n.created_at<now()-interval '1 minute'
       and (n.email_attempt_at is null or n.email_attempt_at<now()-interval '5 minutes')
       and ((n.quote_affaire_id is not null and n.email_to='jeremy@capellaenergy.fr')
            or exists(select from public.acd_request_meters m where m.request_id=n.acd_request_id)))
 then return; end if;
 insert into private.atlas_wakeups(expires) values(now()+interval '60 seconds') returning ticket into token;
 perform net.http_post(url:='https://crm.capellaenergy.fr/api/atlas/delivery',
   headers:=jsonb_build_object('Content-Type','application/json','x-atlas-worker','delivery'),
   body:=jsonb_build_object('ticket',token),timeout_milliseconds:=55000);
end $$;
revoke all on function private.atlas_tick() from public,anon,authenticated,service_role;

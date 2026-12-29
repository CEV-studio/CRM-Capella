-- The network view follows the original partner even if the commercial owner changes.
-- The other views keep their usual ownership and channel rules. No grant changes.
create or replace function public.atlas_team_overview(
 p_channel text default '',p_owner uuid default null,p_bucket text default '',
 p_search text default '',p_page integer default 1
) returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare
 result jsonb;
 network boolean := p_channel='network';
begin
 if auth.uid() is null or not public.is_active_user() or not public.is_admin() then
   raise exception 'Accès refusé' using errcode='42501';
 end if;
 if network then p_channel:='apporteur'; end if;
 with channels as materialized (
  select lead,case when bool_or(channel='terrain') then 'terrain' else 'apporteur' end channel
  from private.atlas_channels() group by lead
 ), latest as (
  select distinct on (prospect_id) prospect_id,status,id,requested_by,submitted_at
  from public.acd_requests order by prospect_id,submitted_at desc,id
 ), records as (
  select coalesce(a.id,p.id) id,a.id deal,p.id lead,d.id partner,
   coalesce(c.channel,case when d.terrain_at is not null then 'terrain' when d.id is not null then 'apporteur' else 'crm' end) channel,
   case when network then d.owner_id else coalesce(a.commercial_id,d.owner_id,p.assigned_to,r.requested_by) end owner_id,
   d.acd_status as portal_status,
   coalesce(nullif(trim(a.raison_sociale),''),nullif(trim(p.raison_sociale),''),d.company_name,
     nullif(trim(concat_ws(' ',p.prenom,p.nom)),''),p.mail,p.ref,'Sans nom') company,
   ft.state supplier_state,coalesce(a.ref,p.ref) ref,coalesce(a.stage,p.stage) stage,r.status acd_status,
   case when a.id is null then r.id end acd,
   greatest(a.updated_at,p.updated_at,r.submitted_at) changed,
   coalesce(a.date_relance,p.next_action_date) due,
   exists(select from public.pieces_jointes j where j.affaire_id=a.id and j.type='Offre') pdf
  from (select * from public.prospects where deleted_at is null) p
  full join (select * from public.affaires where deleted_at is null) a on a.prospect_id=p.id
  left join public.atlas_quote_followup ft on ft.affaire_id=a.id
  left join channels c on c.lead=coalesce(a.prospect_id,p.id)
  left join public.partner_dossiers d on d.prospect_id=coalesce(a.prospect_id,p.id)
  left join latest r on r.prospect_id=p.id
  where (a.id is not null or p.assigned_to is not null or d.owner_id is not null or r.requested_by is not null)
    and (not network or (d.id is not null and d.terrain_at is null and c.channel is distinct from 'terrain'))
 ), entries as materialized (
  select r.*,u.full_name as person,
   case when stage='KO' then 'ko' when deal is not null then
     case when stage='Signé' then 'signed' when stage='RIB' then 'contract'
          when pdf then 'shared' when supplier_state='waiting' then 'waiting'
          when supplier_state='review' then 'review' else 'quote' end
     when acd_status='terminee' then 'ready'
     when acd_status in ('a_traiter','en_cours','envoyee') then 'acd'
     when network and portal_status='archivee' then 'archive'
     else 'lead' end bucket
  from records r left join public.profiles u on u.id=r.owner_id
 ), classified as materialized (
  select e.*,bucket not in ('lead','signed','ko','archive') as in_progress from entries e
 ), people as (
  select id,full_name from public.profiles
   where archived_at is null and is_active and
    (case when p_channel='' or (not network and id=p_owner) then permissions && array['crm','terrain','apporteur']::text[]
          else p_channel=any(permissions) end)
  union select owner_id,person from entries where p_channel='' or channel=p_channel or owner_id=p_owner
 ), team as materialized (
  select * from classified where p_channel='' or channel=p_channel
 ), scores as (
  select p.id,p.full_name,
   case when network then
     case when account.archived_at is not null then 'archived'
          when not account.is_active then 'inactive'
          when 'apporteur'=any(account.permissions) then 'enabled'
          else 'former' end
   end as access_state,
   count(*) filter(where bucket='archive') archives,
   count(t.id) total,count(*) filter(where in_progress) active,
   count(*) filter(where bucket='lead') leads,
   count(*) filter(where bucket in ('acd','ready')) acds,
   count(*) filter(where bucket='quote') quotes,
   count(*) filter(where bucket='waiting') waiting,
   count(*) filter(where bucket='review') review,
   count(*) filter(where bucket='shared') shared,
   count(*) filter(where bucket='contract') contracts,
   count(*) filter(where bucket='signed') signed,
   count(*) filter(where bucket='ko') lost
  from people p left join team t on t.owner_id=p.id
  left join public.profiles account on network and account.id=p.id
  group by p.id,p.full_name,account.id
 ), selection as materialized (
  select * from team where (p_owner is null or owner_id=p_owner)
    and (p_bucket='' or bucket=p_bucket or (p_bucket='active' and in_progress) or (p_bucket='acds' and bucket in ('acd','ready')))
    and (p_search='' or strpos(lower(concat_ws(' ',company,ref,person,stage)),lower(left(p_search,100)))>0)
 ), windowed as (
  select id,deal,lead,partner,channel,person,company,ref,stage,acd_status,acd,changed,due,bucket,in_progress,
   case when network then owner_id end as partner_owner
  from selection order by (bucket='quote') desc,in_progress desc,changed desc nulls last,id
  limit 25 offset (greatest(1,least(p_page,100000))-1)*25
 )
 select jsonb_build_object(
   'totals',(select jsonb_build_object('all',count(*),'crm',count(*) filter(where channel='crm'),
     'terrain',count(*) filter(where channel='terrain'),'apporteur',count(*) filter(where channel='apporteur')) from entries),
   'owner_totals',(select jsonb_build_object('all',count(*),'crm',count(*) filter(where channel='crm'),
     'terrain',count(*) filter(where channel='terrain'),'apporteur',count(*) filter(where channel='apporteur'))
     from entries where owner_id=p_owner),
   'people',coalesce((select jsonb_agg(s order by s.total desc,s.full_name,s.id) from scores s),'[]'),
   'count',(select count(*) from selection),
   'rows',coalesce((select jsonb_agg(w order by (w.bucket='quote') desc,w.in_progress desc,w.changed desc nulls last,w.id) from windowed w),'[]')
 ) into result;
 return result;
end $$;
